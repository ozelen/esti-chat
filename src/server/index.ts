import {
  type Connection,
  Server,
  type WSMessage,
  routePartykitRequest,
} from "partyserver";

import type { ChatMessage, Message, DatabaseState } from "../shared";
/// <reference types="@cloudflare/workers-types" />
import { drizzle, type DrizzleSqliteDODatabase } from 'drizzle-orm/durable-sqlite';
import { migrate } from 'drizzle-orm/durable-sqlite/migrator';
import { eq, and, or } from 'drizzle-orm';
import { nanoid } from 'nanoid';
import {
  usersTable,
  tenantsTable,
  projectsTable,
  taskTypesTable,
  projectTaskTypesTable,
  featuresTable,
  requirementsTable,
  qualityAttributeCategoriesTable,
  qualityAttributeScenariosTable,
} from './db/schema';
/** @ts-ignore */
import migrations from './db/migrations/migrations';

export class Chat extends Server<Env> {
  static options = { hibernate: true };
  db: DrizzleSqliteDODatabase;

  messages = [] as ChatMessage[];

  broadcastMessage(message: Message, exclude?: string[]) {
    this.broadcast(JSON.stringify(message), exclude);
  }

	constructor(ctx: DurableObjectState, env: Env) {
		super(ctx, env);
		this.db = drizzle(ctx.storage, { logger: false });
	}

  onStart() {
    this.ctx.blockConcurrencyWhile(async () => {
			await this._migrate();
		});
    
    // create the messages table if it doesn't exist
    this.ctx.storage.sql.exec(
      `CREATE TABLE IF NOT EXISTS messages (id TEXT PRIMARY KEY, user TEXT, role TEXT, content TEXT)`,
    );

    // load the messages from the database
    this.messages = this.ctx.storage.sql
      .exec(`SELECT * FROM messages`)
      .toArray() as ChatMessage[];
  }

  async _migrate() {
		migrate(this.db, migrations);
	}

  async onConnect(connection: Connection) {
    // Send chat messages
    connection.send(
      JSON.stringify({
        type: "all",
        messages: this.messages,
      } satisfies Message),
    );

    // Fetch and send database state
    const dbState = await this.fetchDatabaseState();
    connection.send(
      JSON.stringify({
        type: "db_sync",
        data: dbState,
      } satisfies Message),
    );
  }

  async fetchDatabaseState(): Promise<DatabaseState> {
    // Convert arrays to Record<number, Entity> format
    const toRecord = <T extends { id: number }>(arr: T[]): Record<number, T> => {
      return arr.reduce((acc, item) => {
        acc[item.id] = item;
        return acc;
      }, {} as Record<number, T>);
    };

    // Fetch all data from database tables
    // Wrap users query in try-catch since the table might not exist
    let users: any[] = [];
    try {
      users = await this.db.select().from(usersTable);
    } catch (error) {
      // Table doesn't exist yet, return empty array
      console.warn('auth_user table not found, skipping users query');
    }

    const [tenants, projects, taskTypes, projectTaskTypes, features, requirements, qualityAttributeCategories, qualityAttributeScenarios] = await Promise.all([
      this.db.select().from(tenantsTable),
      this.db.select().from(projectsTable),
      this.db.select().from(taskTypesTable),
      this.db.select().from(projectTaskTypesTable),
      this.db.select().from(featuresTable),
      this.db.select().from(requirementsTable),
      this.db.select().from(qualityAttributeCategoriesTable),
      this.db.select().from(qualityAttributeScenariosTable),
    ]);

    return {
      users: toRecord(users),
      tenants: toRecord(tenants),
      projects: toRecord(projects),
      taskTypes: toRecord(taskTypes),
      projectTaskTypes: toRecord(projectTaskTypes),
      features: toRecord(features),
      requirements: toRecord(requirements),
      qualityAttributeCategories: toRecord(qualityAttributeCategories),
      qualityAttributeScenarios: toRecord(qualityAttributeScenarios),
    };
  }

  saveMessage(message: ChatMessage) {
    // check if the message already exists
    const existingMessage = this.messages.find((m) => m.id === message.id);
    if (existingMessage) {
      this.messages = this.messages.map((m) => {
        if (m.id === message.id) {
          return message;
        }
        return m;
      });
    } else {
      this.messages.push(message);
    }

    // Use parameterized query to avoid SQL injection
    const contentJson = JSON.stringify(message.content);
    this.ctx.storage.sql.exec(
      `INSERT INTO messages (id, user, role, content) VALUES (?, ?, ?, ?) ON CONFLICT (id) DO UPDATE SET content = ?`,
      message.id,
      message.user,
      message.role,
      contentJson,
      contentJson
    );
  }

  async onMessage(connection: Connection, message: WSMessage) {
    const parsed = JSON.parse(message as string) as Message;
    
    if (parsed.type === "command") {
      if (parsed.command === "create_project") {
        const projectName = parsed.args.join(" ").trim();
        if (projectName) {
          await this.handleCreateProject(projectName, connection.id);
        }
      } else if (parsed.command === "delete_project") {
        const projectName = parsed.args.join(" ").trim();
        if (projectName) {
          await this.handleDeleteProject(projectName, connection.id);
        }
      } else if (parsed.command === "create_feature") {
        const featureTitle = parsed.args[0]?.trim();
        const projectId = parsed.args[1] ? parseInt(parsed.args[1]) : null;
        const featureType = (parsed.args[2] as "epic" | "story" | "task") || "epic";
        const parentId = parsed.args[3] ? parseInt(parsed.args[3]) : null;
        if (featureTitle && projectId) {
          await this.handleCreateFeature(
            featureTitle,
            projectId,
            featureType,
            parentId,
            connection.id
          );
        }
      } else if (parsed.command === "add_task_type") {
        const taskTypeName = parsed.args[0]?.trim();
        const projectId = parsed.args[1] ? parseInt(parsed.args[1]) : null;
        if (taskTypeName && projectId) {
          await this.handleAddTaskType(taskTypeName, projectId, connection.id);
        }
      } else if (parsed.command === "update_project") {
        const projectId = parsed.args[0] ? parseInt(parsed.args[0]) : null;
        const field = parsed.args[1] as string;
        const value = parsed.args[2] as string;
        if (projectId && field && value !== undefined) {
          await this.handleUpdateProject(projectId, field, value, connection.id);
        }
      }
      return;
    }

    // let's broadcast the raw message to everyone else
    this.broadcast(message);

    // let's update our local messages store
    if (parsed.type === "add" || parsed.type === "update") {
      this.saveMessage(parsed);
    }
  }

  async handleCreateProject(projectName: string, connectionId: string) {
    try {
      // Get the first active tenant (or create a default one if none exists)
      let tenants = await this.db.select().from(tenantsTable).where(eq(tenantsTable.is_active, true)).limit(1);
      
      let tenantId: number;
      if (tenants.length === 0) {
        // Create a default tenant if none exists
        const [defaultTenant] = await this.db.insert(tenantsTable).values({
          name: "Default Tenant",
          slug: "default",
          is_active: true,
        }).returning();
        tenantId = defaultTenant.id;
      } else {
        tenantId = tenants[0].id;
      }

      // Generate slug from project name
      const slug = projectName
        .toLowerCase()
        .trim()
        .replace(/[^\w\s-]/g, '') // Remove special characters
        .replace(/\s+/g, '-') // Replace spaces with hyphens
        .replace(/-+/g, '-'); // Replace multiple hyphens with single hyphen

      // Check if project with same slug already exists for this tenant
      const existingProjects = await this.db
        .select()
        .from(projectsTable)
        .where(
          and(
            eq(projectsTable.tenant_id, tenantId),
            eq(projectsTable.slug, slug)
          )
        )
        .limit(1);

      if (existingProjects.length > 0) {
        // Project with this slug already exists, send error message
        const errorMessage: ChatMessage = {
          id: nanoid(8),
          content: `Project with name ${projectName} already exists.`,
          user: "System",
          role: "assistant",
        };
        this.broadcastMessage({
          type: "add",
          ...errorMessage,
        });
        this.saveMessage(errorMessage);
        return;
      }

      // Create the project
      const [newProject] = await this.db
        .insert(projectsTable)
        .values({
          tenant_id: tenantId,
          name: projectName,
          slug: slug,
          description: "",
          is_active: true,
        })
        .returning();

      // Send success message
      const successMessage: ChatMessage = {
        id: nanoid(8),
        content: `Project ${projectName} created successfully!`,
        user: "System",
        role: "assistant",
      };
      this.broadcastMessage({
        type: "add",
        ...successMessage,
      });
      this.saveMessage(successMessage);

      // Broadcast updated database state to all connections
      const dbState = await this.fetchDatabaseState();
      this.broadcast(
        JSON.stringify({
          type: "db_sync",
          data: dbState,
        } satisfies Message)
      );
    } catch (error) {
      console.error("Error creating project:", error);
      const errorMessage: ChatMessage = {
        id: nanoid(8),
        content: `Failed to create project: ${error instanceof Error ? error.message : "Unknown error"}`,
        user: "System",
        role: "assistant",
      };
      this.broadcastMessage({
        type: "add",
        ...errorMessage,
      });
      this.saveMessage(errorMessage);
    }
  }

  async handleDeleteProject(projectName: string, connectionId: string) {
    try {
      // Generate slug from project name to search
      const slug = projectName
        .toLowerCase()
        .trim()
        .replace(/[^\w\s-]/g, '') // Remove special characters
        .replace(/\s+/g, '-') // Replace spaces with hyphens
        .replace(/-+/g, '-'); // Replace multiple hyphens with single hyphen

      // Find project by name or slug
      const projects = await this.db
        .select()
        .from(projectsTable)
        .where(
          or(
            eq(projectsTable.name, projectName),
            eq(projectsTable.slug, slug)
          )
        )
        .limit(1);

      if (projects.length === 0) {
        // Project not found
        const errorMessage: ChatMessage = {
          id: nanoid(8),
          content: `Project ${projectName} not found.`,
          user: "System",
          role: "assistant",
        };
        this.broadcastMessage({
          type: "add",
          ...errorMessage,
        });
        this.saveMessage(errorMessage);
        return;
      }

      const project = projects[0];

      // Delete the project
      await this.db
        .delete(projectsTable)
        .where(eq(projectsTable.id, project.id));

      // Send success message
      const successMessage: ChatMessage = {
        id: nanoid(8),
        content: `Project ${projectName} deleted successfully!`,
        user: "System",
        role: "assistant",
      };
      this.broadcastMessage({
        type: "add",
        ...successMessage,
      });
      this.saveMessage(successMessage);

      // Broadcast updated database state to all connections
      const dbState = await this.fetchDatabaseState();
      this.broadcast(
        JSON.stringify({
          type: "db_sync",
          data: dbState,
        } satisfies Message)
      );
    } catch (error) {
      console.error("Error deleting project:", error);
      const errorMessage: ChatMessage = {
        id: nanoid(8),
        content: `Failed to delete project: ${error instanceof Error ? error.message : "Unknown error"}`,
        user: "System",
        role: "assistant",
      };
      this.broadcastMessage({
        type: "add",
        ...errorMessage,
      });
      this.saveMessage(errorMessage);
    }
  }

  async handleCreateFeature(
    featureTitle: string,
    projectId: number,
    featureType: "epic" | "story" | "task" = "epic",
    parentId: number | null = null,
    connectionId: string
  ) {
    try {
      // Verify project exists
      const projects = await this.db
        .select()
        .from(projectsTable)
        .where(eq(projectsTable.id, projectId))
        .limit(1);

      if (projects.length === 0) {
        const errorMessage: ChatMessage = {
          id: nanoid(8),
          content: `Project with ID ${projectId} not found.`,
          user: "System",
          role: "assistant",
        };
        this.broadcastMessage({
          type: "add",
          ...errorMessage,
        });
        this.saveMessage(errorMessage);
        return;
      }

      const project = projects[0];

      // Verify parent feature exists if provided
      if (parentId) {
        const parentFeatures = await this.db
          .select()
          .from(featuresTable)
          .where(eq(featuresTable.id, parentId))
          .limit(1);

        if (parentFeatures.length === 0) {
          const errorMessage: ChatMessage = {
            id: nanoid(8),
            content: `Parent feature with ID ${parentId} not found.`,
            user: "System",
            role: "assistant",
          };
          this.broadcastMessage({
            type: "add",
            ...errorMessage,
          });
          this.saveMessage(errorMessage);
          return;
        }
      }

      // Create the feature
      const [newFeature] = await this.db
        .insert(featuresTable)
        .values({
          tenant_id: project.tenant_id,
          project_id: projectId,
          parent_id: parentId,
          title: featureTitle,
          description: "",
          feature_type: featureType,
          status: "open",
          priority: 0,
        })
        .returning();

      // Send success message
      const typeLabel = featureType.charAt(0).toUpperCase() + featureType.slice(1);
      const successMessage: ChatMessage = {
        id: nanoid(8),
        content: `${typeLabel} ${featureTitle} created successfully in project ${project.name}!`,
        user: "System",
        role: "assistant",
      };
      this.broadcastMessage({
        type: "add",
        ...successMessage,
      });
      this.saveMessage(successMessage);

      // Broadcast updated database state to all connections
      const dbState = await this.fetchDatabaseState();
      this.broadcast(
        JSON.stringify({
          type: "db_sync",
          data: dbState,
        } satisfies Message)
      );
    } catch (error) {
      console.error("Error creating feature:", error);
      const errorMessage: ChatMessage = {
        id: nanoid(8),
        content: `Failed to create feature: ${error instanceof Error ? error.message : "Unknown error"}`,
        user: "System",
        role: "assistant",
      };
      this.broadcastMessage({
        type: "add",
        ...errorMessage,
      });
      this.saveMessage(errorMessage);
    }
  }

  async handleAddTaskType(
    taskTypeName: string,
    projectId: number,
    connectionId: string
  ) {
    try {
      // Verify project exists
      const projects = await this.db
        .select()
        .from(projectsTable)
        .where(eq(projectsTable.id, projectId))
        .limit(1);

      if (projects.length === 0) {
        const errorMessage: ChatMessage = {
          id: nanoid(8),
          content: `Project with ID ${projectId} not found.`,
          user: "System",
          role: "assistant",
        };
        this.broadcastMessage({
          type: "add",
          ...errorMessage,
        });
        this.saveMessage(errorMessage);
        return;
      }

      const project = projects[0];

      // Generate slug from task type name
      const slug = taskTypeName
        .toLowerCase()
        .trim()
        .replace(/[^\w\s-]/g, '') // Remove special characters
        .replace(/\s+/g, '-') // Replace spaces with hyphens
        .replace(/-+/g, '-'); // Replace multiple hyphens with single hyphen

      // Check if task type exists for this tenant
      let taskTypes = await this.db
        .select()
        .from(taskTypesTable)
        .where(
          and(
            eq(taskTypesTable.tenant_id, project.tenant_id),
            eq(taskTypesTable.slug, slug)
          )
        )
        .limit(1);

      let taskTypeId: number;

      if (taskTypes.length === 0) {
        // Create the task type
        const [newTaskType] = await this.db
          .insert(taskTypesTable)
          .values({
            tenant_id: project.tenant_id,
            name: taskTypeName,
            slug: slug,
            description: "",
            is_active: true,
            order: 0,
          })
          .returning();
        taskTypeId = newTaskType.id;
      } else {
        taskTypeId = taskTypes[0].id;
      }

      // Check if ProjectTaskType connection already exists
      const existingConnections = await this.db
        .select()
        .from(projectTaskTypesTable)
        .where(
          and(
            eq(projectTaskTypesTable.tenant_id, project.tenant_id),
            eq(projectTaskTypesTable.project_id, projectId),
            eq(projectTaskTypesTable.task_type_id, taskTypeId)
          )
        )
        .limit(1);

      if (existingConnections.length > 0) {
        // Connection already exists, just enable it if disabled
        if (!existingConnections[0].is_enabled) {
          await this.db
            .update(projectTaskTypesTable)
            .set({ is_enabled: true, updated_at: new Date() })
            .where(eq(projectTaskTypesTable.id, existingConnections[0].id));
        }

        const successMessage: ChatMessage = {
          id: nanoid(8),
          content: `Task type ${taskTypeName} is already connected to project ${project.name}.`,
          user: "System",
          role: "assistant",
        };
        this.broadcastMessage({
          type: "add",
          ...successMessage,
        });
        this.saveMessage(successMessage);
      } else {
        // Create the ProjectTaskType connection
        await this.db.insert(projectTaskTypesTable).values({
          tenant_id: project.tenant_id,
          project_id: projectId,
          task_type_id: taskTypeId,
          is_enabled: true,
        });

        const createdMsg = taskTypes.length === 0 ? "created and " : "";
        const successMessage: ChatMessage = {
          id: nanoid(8),
          content: `Task type ${taskTypeName} ${createdMsg}connected to project ${project.name}!`,
          user: "System",
          role: "assistant",
        };
        this.broadcastMessage({
          type: "add",
          ...successMessage,
        });
        this.saveMessage(successMessage);
      }

      // Broadcast updated database state to all connections
      const dbState = await this.fetchDatabaseState();
      this.broadcast(
        JSON.stringify({
          type: "db_sync",
          data: dbState,
        } satisfies Message)
      );
    } catch (error) {
      console.error("Error adding task type:", error);
      const errorMessage: ChatMessage = {
        id: nanoid(8),
        content: `Failed to add task type: ${error instanceof Error ? error.message : "Unknown error"}`,
        user: "System",
        role: "assistant",
      };
      this.broadcastMessage({
        type: "add",
        ...errorMessage,
      });
      this.saveMessage(errorMessage);
    }
  }

  async handleUpdateProject(
    projectId: number,
    field: string,
    value: string,
    connectionId: string
  ) {
    try {
      // Find the project
      const projects = await this.db
        .select()
        .from(projectsTable)
        .where(eq(projectsTable.id, projectId))
        .limit(1);

      if (projects.length === 0) {
        const errorMessage: ChatMessage = {
          id: nanoid(8),
          content: `Project with ID ${projectId} not found.`,
          user: "System",
          role: "assistant",
        };
        this.broadcastMessage({
          type: "add",
          ...errorMessage,
        });
        this.saveMessage(errorMessage);
        return;
      }

      const project = projects[0];

      // Update the field
      let updateData: any = {
        updated_at: new Date(),
      };

      if (field === "name") {
        // Generate new slug from name
        const slug = value
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/^-+|-+$/g, "");
        
        // Check if slug already exists for this tenant
        const existingProjects = await this.db
          .select()
          .from(projectsTable)
          .where(
            and(
              eq(projectsTable.tenant_id, project.tenant_id),
              eq(projectsTable.slug, slug)
            )
          )
          .limit(1);

        if (existingProjects.length > 0 && existingProjects[0].id !== projectId) {
          const errorMessage: ChatMessage = {
            id: nanoid(8),
            content: `Project with name ${value} already exists.`,
            user: "System",
            role: "assistant",
          };
          this.broadcastMessage({
            type: "add",
            ...errorMessage,
          });
          this.saveMessage(errorMessage);
          return;
        }

        updateData.name = value;
        updateData.slug = slug;
      } else if (field === "description") {
        updateData.description = value;
      } else {
        const errorMessage: ChatMessage = {
          id: nanoid(8),
          content: `Invalid field: ${field}. Only "name" and "description" can be updated.`,
          user: "System",
          role: "assistant",
        };
        this.broadcastMessage({
          type: "add",
          ...errorMessage,
        });
        this.saveMessage(errorMessage);
        return;
      }

      // Update the project
      await this.db
        .update(projectsTable)
        .set(updateData)
        .where(eq(projectsTable.id, projectId));

      // Send success message
      const fieldLabel = field === "name" ? "Name" : "Description";
      const successMessage: ChatMessage = {
        id: nanoid(8),
        content: `Project ${fieldLabel.toLowerCase()} updated successfully!`,
        user: "System",
        role: "assistant",
      };
      this.broadcastMessage({
        type: "add",
        ...successMessage,
      });
      this.saveMessage(successMessage);

      // Broadcast updated database state to all connections
      const dbState = await this.fetchDatabaseState();
      this.broadcastMessage({
        type: "db_sync",
        data: dbState,
      });
    } catch (error) {
      console.error("Error updating project:", error);
      const errorMessage: ChatMessage = {
        id: nanoid(8),
        content: `Failed to update project: ${error instanceof Error ? error.message : "Unknown error"}`,
        user: "System",
        role: "assistant",
      };
      this.broadcastMessage({
        type: "add",
        ...errorMessage,
      });
      this.saveMessage(errorMessage);
    }
  }
}

export default {
  async fetch(request, env) {
    return (
      (await routePartykitRequest(request, { ...env })) ||
      env.ASSETS.fetch(request)
    );
  },
} satisfies ExportedHandler<Env>;

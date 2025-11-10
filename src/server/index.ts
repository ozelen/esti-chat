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
  changelogTable,
} from './db/schema';
/** @ts-ignore */
import migrations from './db/migrations/migrations';

export class Chat extends Server<Env> {
  static options = { hibernate: true };
  db: DrizzleSqliteDODatabase;

  messages = [] as ChatMessage[];

  broadcastMessage(message: Message, exclude?: string[]) {
    // Convert Date objects to ISO strings for JSON serialization
    const serialized = JSON.stringify(message, (key, value) => {
      if (value instanceof Date) {
        return value.toISOString();
      }
      return value;
    });
    this.broadcast(serialized, exclude);
  }

  // Helper function to create changelog entries
  async createChangelog(
    tenantId: number,
    entityType: string,
    entityId: number,
    by: string,
    action: "create" | "update" | "delete",
    field: string | null,
    oldValue: any,
    newValue: any
  ): Promise<string> {
    const changelogId = nanoid();
    
    // Create payload as change delta
    const payload: Record<string, any> = {};
    if (action === "create") {
      payload[field || "entity"] = newValue;
    } else if (action === "update") {
      payload[field!] = newValue;
    } else if (action === "delete") {
      payload._deleted = true;
    }
    
    // Previous state snapshot
    const previous: Record<string, any> = {};
    if (action === "update" || action === "delete") {
      previous[field || "entity"] = oldValue;
    }
    
    await this.db.insert(changelogTable).values({
      id: changelogId,
      tenant_id: tenantId,
      entity_type: entityType,
      entity_id: entityId,
      by: by,
      revised_by: null,
      status: "new",
      payload: JSON.stringify(payload),
      previous: JSON.stringify(previous),
      created_at: new Date(),
      updated_at: new Date(),
    });
    
    return changelogId;
  }

  // Helper function to apply changelog revert (restore previous state or delete)
  async applyChangelogRevert(
    changelog: { entity_type: string; entity_id: number; tenant_id: number },
    payload: Record<string, any>,
    previous: Record<string, any>
  ) {
    if (changelog.entity_type === "Project") {
      // Check if this was a create action (entity was created)
      if (payload.name && !previous.name) {
        // This was a create - delete the project
        await this.db
          .delete(projectsTable)
          .where(eq(projectsTable.id, changelog.entity_id));
      } else if (payload.name || payload.description !== undefined) {
        // This was an update - restore previous state
        const updateData: any = {
          updated_at: new Date(),
        };
        if (previous.name !== undefined) {
          // Restore previous name and slug
          const slug = previous.name
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, "-")
            .replace(/^-+|-+$/g, "");
          updateData.name = previous.name;
          updateData.slug = slug;
        }
        if (previous.description !== undefined) {
          updateData.description = previous.description;
        }
        await this.db
          .update(projectsTable)
          .set(updateData)
          .where(eq(projectsTable.id, changelog.entity_id));
      }
    } else if (changelog.entity_type === "Feature") {
      // Check if this was a create action
      if (payload.title && !previous.title) {
        // This was a create - delete the feature
        await this.db
          .delete(featuresTable)
          .where(eq(featuresTable.id, changelog.entity_id));
      } else if (payload.title || payload.description !== undefined) {
        // This was an update - restore previous state
        const updateData: any = {
          updated_at: new Date(),
        };
        if (previous.title !== undefined) {
          updateData.title = previous.title;
        }
        if (previous.description !== undefined) {
          updateData.description = previous.description;
        }
        await this.db
          .update(featuresTable)
          .set(updateData)
          .where(eq(featuresTable.id, changelog.entity_id));
      }
    }
    // Add more entity types as needed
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

    // Convert arrays to Record<string, Entity> format for UUID-based entities
    const toRecordString = <T extends { id: string }>(arr: T[]): Record<string, T> => {
      return arr.reduce((acc, item) => {
        acc[item.id] = item;
        return acc;
      }, {} as Record<string, T>);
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

    const [tenants, projects, taskTypes, projectTaskTypes, features, requirements, qualityAttributeCategories, qualityAttributeScenarios, changelogs] = await Promise.all([
      this.db.select().from(tenantsTable),
      this.db.select().from(projectsTable),
      this.db.select().from(taskTypesTable),
      this.db.select().from(projectTaskTypesTable),
      this.db.select().from(featuresTable),
      this.db.select().from(requirementsTable),
      this.db.select().from(qualityAttributeCategoriesTable),
      this.db.select().from(qualityAttributeScenariosTable),
      this.db.select().from(changelogTable),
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
      changelogs: toRecordString(changelogs),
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
        const username = parsed.username || "User";
        if (projectName) {
          await this.handleCreateProject(projectName, username);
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
        const username = parsed.username || "User";
        if (featureTitle && projectId) {
          await this.handleCreateFeature(
            featureTitle,
            projectId,
            featureType,
            parentId,
            username
          );
        } else {
          console.error(`[Command] create_feature failed: missing required args. Title: ${featureTitle}, ProjectId: ${projectId}`);
          throw new Error(`create_feature requires featureTitle and projectId. Got: title=${featureTitle}, projectId=${projectId}`);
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
        const username = parsed.username || "User";
        if (projectId && field && value !== undefined) {
          await this.handleUpdateProject(projectId, field, value, username);
        }
      } else if (parsed.command === "update_feature") {
        const featureId = parsed.args[0] ? parseInt(parsed.args[0]) : null;
        const field = parsed.args[1] as string;
        const value = parsed.args[2] !== undefined ? parsed.args[2] : null;
        const username = parsed.username || "User";
        if (featureId && field && value !== undefined) {
          await this.handleUpdateFeature(featureId, field, value, username);
        }
      } else if (parsed.command === "update_changelog_status") {
        const changelogId = parsed.args[0];
        const newStatus = parsed.args[1] as "approved" | "rejected" | "reverted";
        const username = parsed.username || `user_${connection.id.slice(0, 8)}`;
        if (changelogId && newStatus) {
          await this.handleUpdateChangelogStatus(changelogId, newStatus, username);
        }
      } else if (parsed.command === "revert_changelog") {
        const changelogId = parsed.args[0];
        const username = parsed.username || `user_${connection.id.slice(0, 8)}`;
        if (changelogId) {
          await this.handleRevertChangelog(changelogId, username);
        }
      } else if (parsed.command === "delete_feature") {
        const featureTitle = parsed.args[0]?.trim();
        const projectId = parsed.args[1] ? parseInt(parsed.args[1]) : null;
        const username = parsed.username || "User";
        console.log(`[Command] delete_feature called with title="${featureTitle}", projectId=${projectId}, username="${username}"`);
        if (featureTitle && projectId) {
          await this.handleDeleteFeature(featureTitle, projectId, username);
        } else {
          console.error(`[Command] delete_feature failed: missing required args. Title: ${featureTitle}, ProjectId: ${projectId}`);
          throw new Error(`delete_feature requires featureTitle and projectId. Got: title=${featureTitle}, projectId=${projectId}`);
        }
      } else {
        console.warn(`[Command] Unknown command: ${parsed.command} with args:`, parsed.args);
        throw new Error(`Unknown command: ${parsed.command}`);
      }
      return;
    }

    // Handle free-form messages with the agent (not commands)
    if (parsed.type === "add" && parsed.role === "user") {
      // Check if it's a command (starts with /)
      const isCommand = parsed.content.trim().startsWith("/");
      
      if (!isCommand) {
        // Save and broadcast the user message first
        // Convert parsed message to ChatMessage (without timestamp in Message format)
        const chatMessage: ChatMessage = {
          id: parsed.id,
          content: parsed.content,
          user: parsed.user,
          role: parsed.role,
          timestamp: parsed.timestamp ? (typeof parsed.timestamp === 'string' ? new Date(parsed.timestamp) : parsed.timestamp) : new Date(),
        };
        this.saveMessage(chatMessage);
        this.broadcastMessage(parsed);
        
        // Then let the agent handle it with context
        const userMessage: ChatMessage = {
          id: parsed.id,
          content: parsed.content,
          user: parsed.user,
          role: parsed.role,
          timestamp: new Date(), // Add timestamp for sorting
        };
        await this.handleAgentMessage(
          userMessage,
          connection.id,
          parsed.selectedProjectId,
          parsed.selectedFeatureId
        );
        return;
      }
    }

    // let's broadcast the raw message to everyone else
    this.broadcast(message);

    // let's update our local messages store
    if (parsed.type === "add" || parsed.type === "update") {
      // Convert Message to ChatMessage (handle timestamp conversion)
      const chatMessage: ChatMessage = {
        id: parsed.id,
        content: parsed.content,
        user: parsed.user,
        role: parsed.role,
        timestamp: parsed.timestamp ? (typeof parsed.timestamp === 'string' ? new Date(parsed.timestamp) : parsed.timestamp) : new Date(),
      };
      this.saveMessage(chatMessage);
    }
  }

  async handleAgentMessage(
    userMessage: ChatMessage,
    connectionId: string,
    selectedProjectId?: number,
    selectedFeatureId?: number
  ) {
    try {
      // Get current database state
      const dbState = await this.fetchDatabaseState();
      
      // Log context for debugging
      console.log(`[Agent] Received message with context: selectedProjectId=${selectedProjectId}, selectedFeatureId=${selectedFeatureId}`);
      
      // Get conversation history (last 10 messages for context)
      const recentMessages = this.messages.slice(-10);
      
      // Build project list for context
      const projectsList = Object.values(dbState.projects)
        .map(p => `ID ${p.id}: "${p.name}" (slug: ${p.slug})`)
        .join(", ") || "None";
      
      // Get current project context
      const currentProject = selectedProjectId ? dbState.projects[selectedProjectId] : null;
      const currentFeature = selectedFeatureId ? dbState.features[selectedFeatureId] : null;
      
      // Log what project was found
      if (selectedProjectId) {
        console.log(`[Agent] Looking for project ID ${selectedProjectId}, found:`, currentProject ? currentProject.name : "NOT FOUND");
      }
      
      // Build context information - make it VERY explicit
      let contextInfo = "";
      if (currentProject) {
        contextInfo = `\n\n⚠️ CURRENT CONTEXT (IMPORTANT):\n- The user is currently viewing project "${currentProject.name}" (ID: ${currentProject.id})\n- DEFAULT PROJECT: If the user asks to create features/stories/tasks WITHOUT explicitly mentioning a project name, you MUST use project ID ${currentProject.id}\n- Only use a different project if the user explicitly mentions a different project name`;
        if (currentFeature) {
          contextInfo += `\n- The user is currently viewing ${currentFeature.feature_type} "${currentFeature.title}" (ID: ${currentFeature.id})`;
          if (currentFeature.feature_type === "epic") {
            contextInfo += `\n- DEFAULT PARENT: If the user asks to create stories WITHOUT specifying a parent epic, you MUST use parent_id ${currentFeature.id}`;
          } else if (currentFeature.feature_type === "story") {
            contextInfo += `\n- DEFAULT PARENT: If the user asks to create tasks WITHOUT specifying a parent story, you MUST use parent_id ${currentFeature.id}`;
          }
        }
      } else if (selectedProjectId) {
        console.warn(`[Agent] WARNING: selectedProjectId ${selectedProjectId} provided but project not found in database`);
      }
      
      // Prepare messages for the AI with better instructions
      const messages = [
        {
          role: "system" as const,
          content: `You are a project management assistant. You MUST respond with ONLY a valid JSON object. No explanatory text.

Available projects: ${projectsList}${contextInfo}

Your response must be EXACTLY this format (no other text):
{"commands":[{"command":"create_feature","args":["Feature Name","1","epic"]}]}

Available commands:
- create_project: args = [projectName]
- delete_project: args = [projectName]  
- create_feature: args = [featureTitle, projectId, featureType, parentId?]
  - projectId: Use the numeric ID from the projects list above
  - featureType: "epic", "story", or "task"
  - parentId (optional): For stories, use the epic ID. For tasks, use the story ID. If not provided and context has a parent, use the context parent.
- delete_feature: args = [featureTitle, projectId]
  - Deletes a feature by title within a project. Cannot delete features that have child features.
- update_project: args = [projectId, field, value]
- add_task_type: args = [taskTypeName, projectId]

CRITICAL RULES (READ CAREFULLY):
1. ⚠️ DEFAULT PROJECT: If the user doesn't explicitly mention a project name, you MUST use the CURRENT CONTEXT project ID (shown above)
2. Only use a different project if the user explicitly mentions a different project name
3. Find project ID from the projects list above when user mentions a project name
4. Start your response with { and end with }
5. Include a "commands" array with command objects
6. NO text before or after the JSON
7. For multiple items, add multiple objects to commands array

Example: User says "create features A and B in FateGuard"
You respond: {"commands":[{"command":"create_feature","args":["A","1","epic"]},{"command":"create_feature","args":["B","1","epic"]}]}`,
        },
        ...recentMessages.map((msg) => ({
          role: msg.role as "user" | "assistant",
          content: msg.content,
        })),
        {
          role: "user" as const,
          content: userMessage.content,
        },
      ];

      // Use Gemini API for better reasoning
      let responseText = "I'm sorry, I couldn't process that request.";
      
      try {
        const apiKey = this.env.GEMINI_API_KEY;
        const accountId = this.env.AI_GATEWAY_ACCOUNT_ID;
        const gatewayId = this.env.AI_GATEWAY_ID;
        
        // Use Cloudflare AI Gateway if configured, otherwise use direct API
        const useGateway = accountId && gatewayId;
        
        if (apiKey) {
          if (useGateway) {
            // Use OpenAI-compatible endpoint via AI Gateway (simpler!)
            const baseUrl = `https://gateway.ai.cloudflare.com/v1/${accountId}/${gatewayId}/compat`;
            const models = ["gemini-2.5-flash", "gemini-1.5-flash", "gemini-1.5-pro", "gemini-pro"];
            
            // Try models in order
            for (const model of models) {
              try {
                const response = await fetch(`${baseUrl}/chat/completions`, {
                  method: "POST",
                  headers: {
                    "Content-Type": "application/json",
                    "Authorization": `Bearer ${apiKey}`,
                  },
                  body: JSON.stringify({
                    model: `google-ai-studio/${model}`,
                    messages: messages.map(m => ({
                      role: m.role === "system" ? "system" : m.role,
                      content: m.content,
                    })),
                    temperature: 0.3,
                    max_tokens: 2048,
                  }),
                });
                
                if (response.ok) {
                  const data = await response.json() as {
                    choices?: Array<{
                      message?: {
                        content?: string;
                      };
                    }>;
                  };
                  if (data.choices && data.choices[0] && data.choices[0].message) {
                    responseText = data.choices[0].message.content || responseText;
                    console.log(`[Gemini] Successfully used model: ${model} via AI Gateway`);
                    break;
                  }
                } else if (response.status === 404 && model !== models[models.length - 1]) {
                  console.log(`[Gemini] Model ${model} not available, trying next...`);
                  continue;
                } else {
                  const errorText = await response.text();
                  console.error(`[Gemini] API error with ${model}:`, response.status, errorText);
                  throw new Error(`Gemini API error: ${response.status}`);
                }
              } catch (error) {
                if (model === models[models.length - 1]) {
                  throw error;
                }
                console.warn(`[Gemini] Error with ${model}, trying next model...`);
              }
            }
          } else {
            // Direct Google AI Studio API (provider-native)
            const baseUrl = `https://generativelanguage.googleapis.com/v1`;
            
            // Convert messages to Gemini format
            const systemMessage = messages.find(m => m.role === "system");
            const conversationMessages = messages.filter(m => m.role !== "system");
            
            const geminiContents: Array<{ parts: Array<{ text: string }> }> = [];
            
            if (systemMessage && conversationMessages.length > 0) {
              geminiContents.push({
                parts: [{
                  text: `${systemMessage.content}\n\n${conversationMessages[0].content}`
                }]
              });
              for (let i = 1; i < conversationMessages.length; i++) {
                geminiContents.push({
                  parts: [{ text: conversationMessages[i].content }]
                });
              }
            } else {
              conversationMessages.forEach(msg => {
                geminiContents.push({
                  parts: [{ text: msg.content }]
                });
              });
            }

            const models = ["gemini-1.5-flash", "gemini-1.5-pro", "gemini-pro"];
            let responseTextFound = false;
            
            for (const model of models) {
              try {
                const response = await fetch(`${baseUrl}/models/${model}:generateContent?key=${apiKey}`, {
                  method: "POST",
                  headers: {
                    "Content-Type": "application/json",
                  },
                  body: JSON.stringify({
                    contents: geminiContents,
                    generationConfig: {
                      temperature: 0.3,
                      topK: 40,
                      topP: 0.95,
                      maxOutputTokens: 2048,
                    },
                  }),
                });

                if (response.ok) {
                  const data = await response.json() as {
                    candidates?: Array<{
                      content?: {
                        parts?: Array<{ text?: string }>;
                      };
                    }>;
                  };
                  if (data.candidates && data.candidates[0] && data.candidates[0].content) {
                    responseText = data.candidates[0].content.parts?.[0]?.text || responseText;
                    responseTextFound = true;
                    console.log(`[Gemini] Successfully used model: ${model} (direct API)`);
                    break;
                  }
                } else if (response.status === 404 && model !== models[models.length - 1]) {
                  console.log(`[Gemini] Model ${model} not available, trying next...`);
                  continue;
                } else {
                  const errorText = await response.text();
                  console.error(`[Gemini] API error with ${model}:`, response.status, errorText);
                  if (model === models[models.length - 1]) {
                    throw new Error(`Gemini API error: ${response.status}`);
                  }
                }
              } catch (error) {
                if (model === models[models.length - 1]) {
                  throw error;
                }
                console.warn(`[Gemini] Error with ${model}, trying next model...`);
              }
            }
          }
        } else {
          // Fallback to Cloudflare AI if Gemini key not configured
          if (!this.env.AI) {
            throw new Error("AI binding not configured");
          }

          const response = await this.env.AI.run("@cf/meta/llama-3.1-8b-instruct", {
            messages,
          });

          if (response && typeof response === "object") {
            responseText = (response as any).response || (response as any).description || JSON.stringify(response);
          } else if (response) {
            responseText = String(response);
          }
        }
        } catch (error) {
          console.error("Error calling Gemini API:", error);
          console.log("Falling back to Cloudflare AI...");
          // Fallback to Cloudflare AI if Gemini fails
          try {
            if (this.env.AI) {
              const response = await this.env.AI.run("@cf/meta/llama-3.1-8b-instruct", {
                messages,
              });
              if (response && typeof response === "object") {
                responseText = (response as any).response || (response as any).description || JSON.stringify(response);
              } else if (response) {
                responseText = String(response);
              }
              console.log("[Cloudflare AI] Response received, length:", responseText.length);
            } else {
              console.error("Cloudflare AI not available");
            }
          } catch (fallbackError) {
            console.error("Fallback AI also failed:", fallbackError);
            responseText = "I'm sorry, I couldn't process that request. Please try again.";
          }
        }

      // First, try to parse as JSON object with "commands" field
      let executedCommands: Array<{ command: string; args: string[]; success: boolean }> = [];
      try {
        const parsed = JSON.parse(responseText);
        if (parsed.commands && Array.isArray(parsed.commands)) {
          console.log(`[Agent] Parsed ${parsed.commands.length} commands from AI response:`, parsed.commands);
          
          // Deduplicate commands by creating a signature (command + normalized args)
          const seenCommands = new Set<string>();
          const uniqueCommands: typeof parsed.commands = [];
          for (const cmd of parsed.commands) {
            if (cmd.command && Array.isArray(cmd.args)) {
              // Create a signature: command + normalized args (trimmed, lowercased for comparison)
              const signature = `${cmd.command}:${cmd.args.map((a: any) => String(a).trim().toLowerCase()).join(':')}`;
              if (!seenCommands.has(signature)) {
                seenCommands.add(signature);
                uniqueCommands.push(cmd);
              } else {
                console.log(`[Agent] Skipping duplicate command: ${cmd.command} with args:`, cmd.args);
              }
            }
          }
          
          if (uniqueCommands.length < parsed.commands.length) {
            console.log(`[Agent] Deduplicated ${parsed.commands.length} commands to ${uniqueCommands.length} unique commands`);
          }
          
          // Execute commands from the deduplicated array
          for (const cmd of uniqueCommands) {
            if (cmd.command && Array.isArray(cmd.args)) {
              console.log(`[Agent] Executing command: ${cmd.command} with args:`, cmd.args);
              const resolvedArgs = await this.resolveCommandArgs(
                cmd.command,
                cmd.args,
                dbState,
                selectedProjectId
              );
              // Force override project ID if we have context and it's a create_feature command
              if (selectedProjectId && (cmd.command === "create_feature" || cmd.command === "add_task_type")) {
                if (resolvedArgs.length >= 2) {
                  const currentProjectId = parseInt(resolvedArgs[1]);
                  if (currentProjectId !== selectedProjectId) {
                    console.log(`[Agent] Overriding project ID ${currentProjectId} with context project ID ${selectedProjectId}`);
                    resolvedArgs[1] = selectedProjectId.toString();
                  }
                }
              }
              
              // Set parent_id for stories/tasks if we have context and no parent is specified
              // Also validate and auto-fix missing required parents
              if (cmd.command === "create_feature" && resolvedArgs.length >= 3) {
                const featureType = resolvedArgs[2] as string;
                const hasParent = resolvedArgs.length >= 4 && resolvedArgs[3] && resolvedArgs[3].trim() !== "";
                
                // If we have selectedFeatureId context, use it
                if (selectedFeatureId && currentFeature) {
                  // If creating a story and we're viewing an epic, use the epic as parent
                  if (featureType === "story" && currentFeature.feature_type === "epic" && !hasParent) {
                    console.log(`[Agent] Auto-fixing: Setting parent_id to epic ${currentFeature.id} for story`);
                    if (resolvedArgs.length < 4) {
                      resolvedArgs.push(currentFeature.id.toString());
                    } else {
                      resolvedArgs[3] = currentFeature.id.toString();
                    }
                  }
                  // If creating a task and we're viewing a story, use the story as parent
                  else if (featureType === "task" && currentFeature.feature_type === "story" && !hasParent) {
                    console.log(`[Agent] Auto-fixing: Setting parent_id to story ${currentFeature.id} for task`);
                    if (resolvedArgs.length < 4) {
                      resolvedArgs.push(currentFeature.id.toString());
                    } else {
                      resolvedArgs[3] = currentFeature.id.toString();
                    }
                  }
                }
                
                // Validate: Tasks MUST have a parent (story), Stories SHOULD have a parent (epic)
                // If missing and we can't auto-fix, we'll need to ask
                if (featureType === "task" && !hasParent && (!selectedFeatureId || currentFeature?.feature_type !== "story")) {
                  console.warn(`[Agent] WARNING: Task created without parent_id, but no story context available`);
                  // Try to find a story in the project that could be the parent
                  const projectId = parseInt(resolvedArgs[1]);
                  const projectStories = Object.values(dbState.features).filter(
                    f => f.project_id === projectId && f.feature_type === "story"
                  );
                  if (projectStories.length === 1) {
                    // Only one story in project, use it as parent
                    console.log(`[Agent] Auto-fixing: Found single story in project, using it as parent: ${projectStories[0].id}`);
                    if (resolvedArgs.length < 4) {
                      resolvedArgs.push(projectStories[0].id.toString());
                    } else {
                      resolvedArgs[3] = projectStories[0].id.toString();
                    }
                  } else if (projectStories.length > 1) {
                    // Multiple stories - use the most recently created one (similar to epics)
                    const mostRecentStory = projectStories.sort((a, b) => 
                      new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
                    )[0];
                    console.log(`[Agent] Auto-fixing: Using most recent story as parent: ${mostRecentStory.id} (${mostRecentStory.title})`);
                    if (resolvedArgs.length < 4) {
                      resolvedArgs.push(mostRecentStory.id.toString());
                    } else {
                      resolvedArgs[3] = mostRecentStory.id.toString();
                    }
                  } else {
                    // No stories found - task needs a story parent
                    throw new Error(`Tasks must belong to a story. Please create a story first, or specify which story this task belongs to.`);
                  }
                }
                
                // For stories without parent, try to auto-fix by finding the only epic in the project
                if (featureType === "story" && !hasParent && (!selectedFeatureId || currentFeature?.feature_type !== "epic")) {
                  const projectId = parseInt(resolvedArgs[1]);
                  const projectEpics = Object.values(dbState.features).filter(
                    f => f.project_id === projectId && f.feature_type === "epic"
                  );
                  if (projectEpics.length === 1) {
                    // Only one epic in project, use it as parent
                    console.log(`[Agent] Auto-fixing: Found single epic in project, using it as parent: ${projectEpics[0].id}`);
                    if (resolvedArgs.length < 4) {
                      resolvedArgs.push(projectEpics[0].id.toString());
                    } else {
                      resolvedArgs[3] = projectEpics[0].id.toString();
                    }
                  } else if (projectEpics.length > 1) {
                    // Multiple epics - we could use the most recently created one, or the one that has the most stories
                    // For now, use the most recently created epic
                    const mostRecentEpic = projectEpics.sort((a, b) => 
                      new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
                    )[0];
                    console.log(`[Agent] Auto-fixing: Using most recent epic as parent: ${mostRecentEpic.id} (${mostRecentEpic.title})`);
                    if (resolvedArgs.length < 4) {
                      resolvedArgs.push(mostRecentEpic.id.toString());
                    } else {
                      resolvedArgs[3] = mostRecentEpic.id.toString();
                    }
                  } else {
                    console.warn(`[Agent] WARNING: Story created without parent_id (epic). No epics found in project. It will appear as an orphaned story.`);
                  }
                }
              }
              
              try {
                await this.onMessage(
                  { id: connectionId } as Connection,
                  JSON.stringify({ type: "command", command: cmd.command, args: resolvedArgs }) as WSMessage
                );
                executedCommands.push({ command: cmd.command, args: resolvedArgs, success: true });
                await new Promise(resolve => setTimeout(resolve, 100));
                const updatedDbState = await this.fetchDatabaseState();
                Object.assign(dbState, updatedDbState);
              } catch (e) {
                const errorMsg = e instanceof Error ? e.message : String(e);
                console.error(`Error executing command ${cmd.command} with args ${JSON.stringify(resolvedArgs)}:`, errorMsg);
                
                // If it's a validation error asking for more info, treat it as needing user input
                if (errorMsg.includes("I need to know") || errorMsg.includes("Please specify") || errorMsg.includes("must belong to")) {
                  // Send the error message to the user as a clarification request
                  const clarificationMessage: ChatMessage = {
                    id: nanoid(8),
                    content: errorMsg,
                    user: "Assistant",
                    role: "assistant",
                  };
                  this.broadcastMessage({
                    type: "add",
                    ...clarificationMessage,
                  });
                  this.saveMessage(clarificationMessage);
                  // Don't mark as failed - it's a clarification request
                  executedCommands.push({ command: cmd.command, args: resolvedArgs, success: false });
                } else {
                  executedCommands.push({ command: cmd.command, args: resolvedArgs, success: false });
                }
              }
            }
          }
        }
      } catch (e) {
        // Not a JSON object, try the old extraction method
        executedCommands = await this.extractAndExecuteCommands(
          responseText,
          dbState,
          connectionId,
          selectedProjectId,
          selectedFeatureId
        );
      }

      // Create a clean response message
      const finalResponse = executedCommands.length > 0
        ? await this.createCommandSummary(executedCommands, responseText)
        : "I understand your request, but I couldn't find any commands to execute. Please try rephrasing or use a command directly.";

      const assistantMessage: ChatMessage = {
        id: nanoid(8),
        content: finalResponse,
        user: "Assistant",
        role: "assistant",
        timestamp: new Date(), // Add timestamp for sorting
      };

      // Broadcast and save the assistant's response
      this.broadcastMessage({
        type: "add",
        ...assistantMessage,
      });
      this.saveMessage(assistantMessage);
    } catch (error) {
      console.error("Error handling agent message:", error);
      const errorMessage: ChatMessage = {
        id: nanoid(8),
        content: "I'm sorry, I encountered an error processing your request. Please try again or use a command.",
        user: "Assistant",
        role: "assistant",
      };
      this.broadcastMessage({
        type: "add",
        ...errorMessage,
      });
      this.saveMessage(errorMessage);
    }
  }

  async extractAndExecuteCommands(
    responseText: string,
    dbState: DatabaseState,
    connectionId: string,
    defaultProjectId?: number,
    defaultFeatureId?: number
  ): Promise<Array<{ command: string; args: string[]; success: boolean }>> {
    const executedCommands: Array<{ command: string; args: string[]; success: boolean }> = [];
    
    try {
      // Clean the response text - remove markdown code blocks if present
      let cleanText = responseText
        .replace(/```json\n?/g, "")
        .replace(/```\n?/g, "")
        .trim();
      
      // Try to find JSON array of commands (most common case)
      let jsonMatch = cleanText.match(/\[[\s\S]*?\{[\s\S]*?"command"[\s\S]*?\}[\s\S]*?\]/);
      
      // If no array, try to find single command object
      if (!jsonMatch) {
        jsonMatch = cleanText.match(/\{[\s\S]*?"command"[\s\S]*?\}/);
      }

      // If still no match, try to find any JSON-like structure
      if (!jsonMatch) {
        // Look for array brackets
        const arrayStart = cleanText.indexOf('[');
        const arrayEnd = cleanText.lastIndexOf(']');
        if (arrayStart !== -1 && arrayEnd !== -1 && arrayEnd > arrayStart) {
          jsonMatch = [cleanText.substring(arrayStart, arrayEnd + 1)];
        }
      }

      if (jsonMatch) {
        const jsonStr = jsonMatch[0];
        let commands: any[] = [];
        
        try {
          const parsed = JSON.parse(jsonStr);
          commands = Array.isArray(parsed) ? parsed : [parsed];
        } catch (e) {
          // Try to extract multiple command objects using a more flexible regex
          const commandMatches = cleanText.matchAll(/\{[^{}]*"command"[^{}]*\}/g);
          for (const match of commandMatches) {
            try {
              const parsed = JSON.parse(match[0]);
              if (parsed.command) {
                commands.push(parsed);
              }
            } catch (e2) {
              // Try to fix common JSON issues
              try {
                // Fix unquoted keys
                let fixed = match[0].replace(/(\w+):/g, '"$1":');
                const parsed = JSON.parse(fixed);
                if (parsed.command) {
                  commands.push(parsed);
                }
              } catch (e3) {
                console.error("Failed to parse command JSON:", match[0]);
              }
            }
          }
        }

        // Execute commands sequentially
        for (const commandData of commands) {
          if (commandData.command && Array.isArray(commandData.args)) {
            // Resolve project names to IDs
            const resolvedArgs = await this.resolveCommandArgs(
              commandData.command,
              commandData.args,
              dbState,
              defaultProjectId
            );
            // Force override project ID if we have context and it's a create_feature command
            if (defaultProjectId && (commandData.command === "create_feature" || commandData.command === "add_task_type")) {
              if (resolvedArgs.length >= 2) {
                const currentProjectId = parseInt(resolvedArgs[1]);
                if (currentProjectId !== defaultProjectId) {
                  console.log(`[Agent] Overriding project ID ${currentProjectId} with context project ID ${defaultProjectId}`);
                  resolvedArgs[1] = defaultProjectId.toString();
                }
              }
            }
            
            // Set parent_id for stories/tasks if we have context
            if (commandData.command === "create_feature" && defaultFeatureId && resolvedArgs.length >= 3) {
              const featureType = resolvedArgs[2];
              const hasParent = resolvedArgs.length >= 4 && resolvedArgs[3] && resolvedArgs[3].trim() !== "";
              const currentFeature = dbState.features[defaultFeatureId];
              
              // If creating a story and we're viewing an epic, use the epic as parent
              if (featureType === "story" && currentFeature?.feature_type === "epic" && !hasParent) {
                console.log(`[Agent] Setting parent_id to epic ${currentFeature.id} for story`);
                if (resolvedArgs.length < 4) {
                  resolvedArgs.push(currentFeature.id.toString());
                } else {
                  resolvedArgs[3] = currentFeature.id.toString();
                }
              }
              // If creating a task and we're viewing a story, use the story as parent
              else if (featureType === "task" && currentFeature?.feature_type === "story" && !hasParent) {
                console.log(`[Agent] Setting parent_id to story ${currentFeature.id} for task`);
                if (resolvedArgs.length < 4) {
                  resolvedArgs.push(currentFeature.id.toString());
                } else {
                  resolvedArgs[3] = currentFeature.id.toString();
                }
              }
            }

            try {
              // Execute the command
              const commandMessage: Message = {
                type: "command",
                command: commandData.command,
                args: resolvedArgs,
              };
              
              await this.onMessage(
                { id: connectionId } as Connection,
                JSON.stringify(commandMessage) as WSMessage
              );
              
              executedCommands.push({
                command: commandData.command,
                args: resolvedArgs,
                success: true,
              });
              
              // Wait a bit between commands to ensure database updates
              await new Promise(resolve => setTimeout(resolve, 100));
              
              // Refresh database state after each command
              const updatedDbState = await this.fetchDatabaseState();
              Object.assign(dbState, updatedDbState);
            } catch (error) {
              console.error(`Error executing command ${commandData.command}:`, error);
              executedCommands.push({
                command: commandData.command,
                args: resolvedArgs,
                success: false,
              });
            }
          }
        }
      }
    } catch (e) {
      console.error("Error extracting commands:", e);
    }

    return executedCommands;
  }

  async resolveCommandArgs(
    command: string,
    args: string[],
    dbState: DatabaseState,
    defaultProjectId?: number
  ): Promise<string[]> {
    const resolvedArgs = [...args];

    // For create_feature and add_task_type - resolve project name to ID (projectId is 2nd arg)
    if (command === "create_feature" || command === "add_task_type") {
      if (args.length >= 2) {
        const projectIdentifier = String(args[1]).trim();
        // Check if it's a number (already an ID)
        const projectId = parseInt(projectIdentifier);
        if (isNaN(projectId)) {
          // It's a project name, find the ID
          const project = Object.values(dbState.projects).find(
            (p) => p.name.toLowerCase() === projectIdentifier.toLowerCase() ||
                   p.slug.toLowerCase() === projectIdentifier.toLowerCase() ||
                   p.name.toLowerCase().includes(projectIdentifier.toLowerCase()) ||
                   p.slug.toLowerCase().includes(projectIdentifier.toLowerCase())
          );
          if (project) {
            resolvedArgs[1] = project.id.toString();
            console.log(`Resolved project "${projectIdentifier}" to ID ${project.id}`);
          } else {
            // If no project found by name and we have a default project from context, use it
            if (defaultProjectId && dbState.projects[defaultProjectId]) {
              console.log(`Project "${projectIdentifier}" not found, using default context project ID ${defaultProjectId}`);
              resolvedArgs[1] = defaultProjectId.toString();
            } else {
              console.error(`Project "${projectIdentifier}" not found. Available: ${Object.values(dbState.projects).map(p => p.name).join(", ")}`);
              throw new Error(`Project "${projectIdentifier}" not found`);
            }
          }
        } else {
          // Verify the ID exists
          if (!dbState.projects[projectId]) {
            // If the ID doesn't exist but we have a default project from context, use it
            if (defaultProjectId && dbState.projects[defaultProjectId]) {
              console.log(`Project ID ${projectId} not found, using default context project ID ${defaultProjectId}`);
              resolvedArgs[1] = defaultProjectId.toString();
            } else {
              throw new Error(`Project with ID ${projectId} not found`);
            }
          }
        }
      } else if (defaultProjectId && dbState.projects[defaultProjectId]) {
        // If no project specified at all, use the default from context
        console.log(`No project specified, using default context project ID ${defaultProjectId}`);
        resolvedArgs[1] = defaultProjectId.toString();
      }
    }

    // For update_project - resolve project name to ID (projectId is 1st arg, field is 2nd arg)
    if (command === "update_project") {
      if (args.length >= 1) {
        const projectIdentifier = String(args[0]).trim();
        // Check if it's a number (already an ID)
        const projectId = parseInt(projectIdentifier);
        if (isNaN(projectId)) {
          // It's a project name, find the ID
          const project = Object.values(dbState.projects).find(
            (p) => p.name.toLowerCase() === projectIdentifier.toLowerCase() ||
                   p.slug.toLowerCase() === projectIdentifier.toLowerCase() ||
                   p.name.toLowerCase().includes(projectIdentifier.toLowerCase()) ||
                   p.slug.toLowerCase().includes(projectIdentifier.toLowerCase())
          );
          if (project) {
            resolvedArgs[0] = project.id.toString();
            console.log(`Resolved project "${projectIdentifier}" to ID ${project.id}`);
          } else {
            // If no project found by name and we have a default project from context, use it
            if (defaultProjectId && dbState.projects[defaultProjectId]) {
              console.log(`Project "${projectIdentifier}" not found, using default context project ID ${defaultProjectId}`);
              resolvedArgs[0] = defaultProjectId.toString();
            } else {
              console.error(`Project "${projectIdentifier}" not found. Available: ${Object.values(dbState.projects).map(p => p.name).join(", ")}`);
              throw new Error(`Project "${projectIdentifier}" not found`);
            }
          }
        } else {
          // Verify the ID exists
          if (!dbState.projects[projectId]) {
            // If the ID doesn't exist but we have a default project from context, use it
            if (defaultProjectId && dbState.projects[defaultProjectId]) {
              console.log(`Project ID ${projectId} not found, using default context project ID ${defaultProjectId}`);
              resolvedArgs[0] = defaultProjectId.toString();
            } else {
              throw new Error(`Project with ID ${projectId} not found`);
            }
          }
        }
      } else if (defaultProjectId && dbState.projects[defaultProjectId]) {
        // If no project specified at all, use the default from context
        console.log(`No project specified, using default context project ID ${defaultProjectId}`);
        resolvedArgs[0] = defaultProjectId.toString();
      }
    }

    return resolvedArgs;
  }

  async createCommandSummary(
    executedCommands: Array<{ command: string; args: string[]; success: boolean }>,
    originalResponse: string
  ): Promise<string> {
    const successful = executedCommands.filter(c => c.success);
    const failed = executedCommands.filter(c => !c.success);

    if (successful.length === 0 && failed.length === 0) {
      // No commands found, return original response with JSON removed
      const cleaned = originalResponse
        .replace(/\[?\{[\s\S]*?"command"[\s\S]*?\}[\s\S]*?\]?/g, "")
        .replace(/```json\n?/g, "")
        .replace(/```\n?/g, "")
        .trim();
      return cleaned || "I understand your request, but I couldn't find any commands to execute.";
    }

    // Get current database state to resolve project names
    const dbState = await this.fetchDatabaseState();

    let summary = "";
    
    if (successful.length > 0) {
      const actions = successful.map(c => {
        if (c.command === "create_feature") {
          // c.args = [featureTitle, projectId, featureType]
          const projectId = parseInt(c.args[1]);
          const project = dbState.projects[projectId];
          const projectName = project ? ` in project "${project.name}"` : "";
          const featureType = c.args[2] || "epic";
          return `created ${featureType} "${c.args[0]}"${projectName}`;
        } else if (c.command === "create_project") {
          return `created project "${c.args[0]}"`;
        } else if (c.command === "delete_project") {
          return `deleted project "${c.args[0]}"`;
        } else if (c.command === "update_project") {
          const projectId = parseInt(c.args[0]);
          const project = dbState.projects[projectId];
          const projectName = project ? `"${project.name}"` : `ID ${c.args[0]}`;
          return `updated project ${projectName}`;
        } else if (c.command === "add_task_type") {
          const projectId = parseInt(c.args[1]);
          const project = dbState.projects[projectId];
          const projectName = project ? ` in project "${project.name}"` : "";
          return `added task type "${c.args[0]}"${projectName}`;
        } else if (c.command === "delete_feature") {
          const projectId = parseInt(c.args[1]);
          const project = dbState.projects[projectId];
          const projectName = project ? ` in project "${project.name}"` : "";
          return `deleted feature "${c.args[0]}"${projectName}`;
        }
        // For unknown commands, return a readable version with args info
        const readable = c.command.replace(/_/g, " ");
        return `${readable} (unknown command)`;
      });
      summary = `I've successfully ${actions.join(", ")}.`;
    }

    if (failed.length > 0) {
      const failedDetails = failed.map(c => {
        const readable = c.command.replace(/_/g, " ");
        const argsInfo = c.args.length > 0 ? ` with ${c.args.length} args` : "";
        return `${readable}${argsInfo}`;
      });
      summary += ` However, ${failed.length} command(s) failed: ${failedDetails.join(", ")}.`;
    }
    
    // If no successful commands but we have failed ones, show that
    if (successful.length === 0 && failed.length > 0) {
      summary = `I attempted to execute ${failed.length} command(s), but they all failed. Please check the command format and try again.`;
    }

    return summary || "Commands executed.";
  }

  async handleCreateProject(projectName: string, username: string) {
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

      // Create changelog entry
      await this.createChangelog(
        tenantId,
        "Project",
        newProject.id,
        username,
        "create",
        "name",
        null,
        projectName
      );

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
    username: string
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
      console.log(`[handleCreateFeature] Creating feature: title="${featureTitle}", projectId=${projectId}, type=${featureType}, parentId=${parentId}`);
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

      console.log(`[handleCreateFeature] Feature created successfully: id=${newFeature.id}, title="${newFeature.title}"`);

      // Create changelog entry
      await this.createChangelog(
        project.tenant_id,
        "Feature",
        newFeature.id,
        username,
        "create",
        "title",
        null,
        featureTitle
      );

      // Broadcast updated database state to all connections
      const dbState = await this.fetchDatabaseState();
      const projectFeatures = Object.values(dbState.features).filter(f => f.project_id === projectId);
      console.log(`[handleCreateFeature] Broadcasting db_sync. Features in project ${projectId}: ${projectFeatures.length} (ids: ${projectFeatures.map(f => f.id).join(", ")})`);
      
      this.broadcast(
        JSON.stringify({
          type: "db_sync",
          data: dbState,
        } satisfies Message)
      );
      
      console.log(`[handleCreateFeature] db_sync broadcast complete`);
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

  async handleDeleteFeature(
    featureTitle: string,
    projectId: number,
    username: string
  ) {
    try {
      console.log(`[handleDeleteFeature] Looking for feature "${featureTitle}" in project ${projectId}`);
      
      // Find the feature by title and project
      const features = await this.db
        .select()
        .from(featuresTable)
        .where(
          and(
            eq(featuresTable.project_id, projectId),
            eq(featuresTable.title, featureTitle)
          )
        )
        .limit(1);

      console.log(`[handleDeleteFeature] Found ${features.length} feature(s) matching title "${featureTitle}" in project ${projectId}`);
      
      if (features.length === 0) {
        // Try to find all features in the project to help debug
        const allFeatures = await this.db
          .select({ id: featuresTable.id, title: featuresTable.title, feature_type: featuresTable.feature_type })
          .from(featuresTable)
          .where(eq(featuresTable.project_id, projectId));
        console.log(`[handleDeleteFeature] Available features in project ${projectId}:`, allFeatures.map(f => `"${f.title}" (${f.feature_type}, id=${f.id})`).join(", "));
        
        const errorMessage: ChatMessage = {
          id: nanoid(8),
          content: `Feature "${featureTitle}" not found in project. Available features: ${allFeatures.map(f => f.title).join(", ") || "none"}`,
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

      const feature = features[0];
      console.log(`[handleDeleteFeature] Found feature: id=${feature.id}, title="${feature.title}", type=${feature.feature_type}, parent_id=${feature.parent_id}`);

      // Check if feature has children (stories under epics, tasks under stories)
      const childFeatures = await this.db
        .select()
        .from(featuresTable)
        .where(eq(featuresTable.parent_id, feature.id));

      console.log(`[handleDeleteFeature] Feature has ${childFeatures.length} child feature(s)`);
      
      if (childFeatures.length > 0) {
        const childTitles = childFeatures.map(c => c.title).join(", ");
        console.log(`[handleDeleteFeature] Cannot delete - has children: ${childTitles}`);
        const errorMessage: ChatMessage = {
          id: nanoid(8),
          content: `Cannot delete feature "${featureTitle}" because it has child features: ${childTitles}. Please delete child features first.`,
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

      // Get project for tenant_id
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

      // Create changelog entry before deletion
      await this.createChangelog(
        project.tenant_id,
        "Feature",
        feature.id,
        username,
        "delete",
        "title",
        feature.title,
        null
      );

      // Delete the feature
      console.log(`[handleDeleteFeature] Deleting feature id=${feature.id}`);
      await this.db
        .delete(featuresTable)
        .where(eq(featuresTable.id, feature.id));

      console.log(`[handleDeleteFeature] Feature deleted successfully, broadcasting updated state`);
      
      // Broadcast updated database state
      const dbState = await this.fetchDatabaseState();
      const featuresList = Object.values(dbState.features).map(f => `"${f.title}" (id=${f.id})`).join(", ");
      console.log(`[handleDeleteFeature] Broadcasting db_sync with ${Object.keys(dbState.features).length} features: ${featuresList || "none"}`);
      
      const syncMessage = JSON.stringify({
        type: "db_sync",
        data: dbState,
      } satisfies Message);
      
      this.broadcast(syncMessage);
      console.log(`[handleDeleteFeature] State broadcast complete, message length: ${syncMessage.length} bytes`);
    } catch (error) {
      console.error("[handleDeleteFeature] Error deleting feature:", error);
      const errorMessage: ChatMessage = {
        id: nanoid(8),
        content: `Failed to delete feature: ${error instanceof Error ? error.message : "Unknown error"}`,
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
    username: string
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

      // Store old value for changelog
      const oldValue = field === "name" ? project.name : project.description;

      // Update the project
      await this.db
        .update(projectsTable)
        .set(updateData)
        .where(eq(projectsTable.id, projectId));

      // Create changelog entry
      await this.createChangelog(
        project.tenant_id,
        "Project",
        projectId,
        username,
        "update",
        field,
        oldValue,
        value
      );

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

  async handleUpdateFeature(
    featureId: number,
    field: string,
    value: string | number | null,
    username: string
  ) {
    try {
      // Find the feature
      const features = await this.db
        .select()
        .from(featuresTable)
        .where(eq(featuresTable.id, featureId))
        .limit(1);

      if (features.length === 0) {
        const errorMessage: ChatMessage = {
          id: nanoid(8),
          content: `Feature with ID ${featureId} not found.`,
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

      const feature = features[0];

      // Update the field
      let updateData: any = {
        updated_at: new Date(),
      };

      if (field === "task_type_id") {
        // Validate task_type_id if provided
        if (value !== null && value !== "") {
          const taskTypeId = typeof value === "string" ? parseInt(value) : value;
          if (isNaN(taskTypeId)) {
            const errorMessage: ChatMessage = {
              id: nanoid(8),
              content: `Invalid task_type_id: ${value}. Must be a number.`,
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
          updateData.task_type_id = taskTypeId;
        } else {
          // Clear task_type_id
          updateData.task_type_id = null;
        }
      } else {
        const errorMessage: ChatMessage = {
          id: nanoid(8),
          content: `Invalid field: ${field}. Only "task_type_id" can be updated for features.`,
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

      // Store old value for changelog
      const oldValue = feature.task_type_id;

      // Update the feature
      await this.db
        .update(featuresTable)
        .set(updateData)
        .where(eq(featuresTable.id, featureId));

      // Create changelog entry
      await this.createChangelog(
        feature.tenant_id,
        "Feature",
        featureId,
        username,
        "update",
        field,
        oldValue,
        updateData.task_type_id
      );

      // Broadcast updated database state to all connections
      const dbState = await this.fetchDatabaseState();
      this.broadcastMessage({
        type: "db_sync",
        data: dbState,
      });
    } catch (error) {
      console.error("Error updating feature:", error);
      const errorMessage: ChatMessage = {
        id: nanoid(8),
        content: `Failed to update feature: ${error instanceof Error ? error.message : "Unknown error"}`,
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

  async handleUpdateChangelogStatus(
    changelogId: string,
    newStatus: "approved" | "rejected" | "reverted",
    username: string
  ) {
    try {
      // Get the changelog
      const changelogs = await this.db
        .select()
        .from(changelogTable)
        .where(eq(changelogTable.id, changelogId))
        .limit(1);

      if (changelogs.length === 0) {
        const errorMessage: ChatMessage = {
          id: nanoid(8),
          content: `Changelog ${changelogId} not found.`,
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

      const changelog = changelogs[0];

      // Only allow status updates from "new" to "approved" or "rejected"
      if (changelog.status !== "new" && newStatus !== "reverted") {
        const errorMessage: ChatMessage = {
          id: nanoid(8),
          content: `Cannot update changelog status from "${changelog.status}" to "${newStatus}". Only "new" changelogs can be approved or rejected.`,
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

      // Parse payload and previous to understand the change
      const payload = JSON.parse(changelog.payload);
      const previous = JSON.parse(changelog.previous);

      // Apply or revert the change based on status
      if (newStatus === "approved") {
        // Change is already applied (we apply it when creating the changelog)
        // Just mark as approved - no action needed
      } else if (newStatus === "rejected") {
        // Revert the change: restore previous state or delete if it was a create
        await this.applyChangelogRevert(changelog, payload, previous);
      }

      // Update the changelog status
      await this.db
        .update(changelogTable)
        .set({
          status: newStatus,
          revised_by: username,
          updated_at: new Date(),
        })
        .where(eq(changelogTable.id, changelogId));

      const successMessage: ChatMessage = {
        id: nanoid(8),
        content: `Changelog ${changelogId} ${newStatus} by ${username}.`,
        user: "System",
        role: "assistant",
      };
      this.broadcastMessage({
        type: "add",
        ...successMessage,
      });
      this.saveMessage(successMessage);

      // Broadcast updated database state
      const dbState = await this.fetchDatabaseState();
      this.broadcast(
        JSON.stringify({
          type: "db_sync",
          data: dbState,
        } satisfies Message)
      );
    } catch (error) {
      console.error("Error updating changelog status:", error);
      const errorMessage: ChatMessage = {
        id: nanoid(8),
        content: `Failed to update changelog status: ${error instanceof Error ? error.message : "Unknown error"}`,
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

  async handleRevertChangelog(changelogId: string, username: string) {
    try {
      // Get the changelog to revert
      const changelogs = await this.db
        .select()
        .from(changelogTable)
        .where(eq(changelogTable.id, changelogId))
        .limit(1);

      if (changelogs.length === 0) {
        const errorMessage: ChatMessage = {
          id: nanoid(8),
          content: `Changelog ${changelogId} not found.`,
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

      const changelog = changelogs[0];

      // Only allow reverting approved changelogs
      if (changelog.status !== "approved") {
        const errorMessage: ChatMessage = {
          id: nanoid(8),
          content: `Cannot revert changelog with status "${changelog.status}". Only "approved" changelogs can be reverted.`,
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

      // Parse payload and previous to understand the change
      const payload = JSON.parse(changelog.payload);
      const previous = JSON.parse(changelog.previous);

      // Revert the change: restore previous state or delete if it was a create
      await this.applyChangelogRevert(changelog, payload, previous);

      // Also update the original changelog status to "reverted"
      await this.db
        .update(changelogTable)
        .set({
          status: "reverted",
          revised_by: username,
          updated_at: new Date(),
        })
        .where(eq(changelogTable.id, changelogId));

      const successMessage: ChatMessage = {
        id: nanoid(8),
        content: `Changelog ${changelogId} reverted. Changes have been undone.`,
        user: "System",
        role: "assistant",
      };
      this.broadcastMessage({
        type: "add",
        ...successMessage,
      });
      this.saveMessage(successMessage);

      // Broadcast updated database state
      const dbState = await this.fetchDatabaseState();
      this.broadcast(
        JSON.stringify({
          type: "db_sync",
          data: dbState,
        } satisfies Message)
      );
    } catch (error) {
      console.error("Error reverting changelog:", error);
      const errorMessage: ChatMessage = {
        id: nanoid(8),
        content: `Failed to revert changelog: ${error instanceof Error ? error.message : "Unknown error"}`,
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

export { ArchitectureAgent } from './architecture-agent';

export default {
  async fetch(request, env) {
    return (
      (await routePartykitRequest(request, { ...env })) ||
      env.ASSETS.fetch(request)
    );
  },
} satisfies ExportedHandler<Env>;

import type { DatabaseState, Project, Feature } from "../shared";
import type { Chat } from "./index";

// Tool definitions for the agent
export interface AgentTools {
  listProjects: () => Promise<Project[]>;
  getProject: (projectId: number) => Promise<Project | null>;
  createProject: (name: string, description?: string) => Promise<Project>;
  updateProject: (projectId: number, field: string, value: string) => Promise<void>;
  deleteProject: (projectId: number) => Promise<void>;
  listFeatures: (projectId: number) => Promise<Feature[]>;
  getFeature: (featureId: number) => Promise<Feature | null>;
  createFeature: (
    projectId: number,
    title: string,
    featureType: "epic" | "story" | "task",
    parentId?: number
  ) => Promise<Feature>;
  updateFeature: (featureId: number, field: string, value: string) => Promise<void>;
  deleteFeature: (featureId: number) => Promise<void>;
}

// Create tools bound to the Chat instance
export function createAgentTools(chat: Chat, dbState: DatabaseState): AgentTools {
  return {
    listProjects: async () => {
      return Object.values(dbState.projects).filter((p) => p.is_active);
    },

    getProject: async (projectId: number) => {
      return dbState.projects[projectId] || null;
    },

    createProject: async (name: string, description = "") => {
      // This will be handled by calling the existing handleCreateProject
      // For now, we'll return a placeholder - the actual implementation
      // will be done through the command system
      throw new Error("Use command system for creation");
    },

    updateProject: async (projectId: number, field: string, value: string) => {
      // This will be handled by calling the existing handleUpdateProject
      throw new Error("Use command system for updates");
    },

    deleteProject: async (projectId: number) => {
      // This will be handled by calling the existing handleDeleteProject
      throw new Error("Use command system for deletion");
    },

    listFeatures: async (projectId: number) => {
      return Object.values(dbState.features).filter(
        (f) => f.project_id === projectId
      );
    },

    getFeature: async (featureId: number) => {
      return dbState.features[featureId] || null;
    },

    createFeature: async (
      projectId: number,
      title: string,
      featureType: "epic" | "story" | "task",
      parentId?: number
    ) => {
      throw new Error("Use command system for creation");
    },

    updateFeature: async (featureId: number, field: string, value: string) => {
      throw new Error("Use command system for updates");
    },

    deleteFeature: async (featureId: number) => {
      throw new Error("Use command system for deletion");
    },
  };
}

// Agent system prompt
export const AGENT_SYSTEM_PROMPT = `You are a helpful project management assistant. You help users manage their projects and features.

You have access to the following tools:
- listProjects: Get all active projects
- getProject: Get details of a specific project by ID
- createProject: Create a new project (name, optional description)
- updateProject: Update a project field (projectId, field, value)
- deleteProject: Delete a project by ID
- listFeatures: Get all features for a project
- getFeature: Get details of a specific feature by ID
- createFeature: Create a new feature (projectId, title, featureType: epic/story/task, optional parentId)
- updateFeature: Update a feature field (featureId, field, value)
- deleteFeature: Delete a feature by ID

When users ask you to do something, use the appropriate tools. Be conversational and helpful.
Always confirm actions before executing destructive operations like delete.

Feature types follow a hierarchy: epic > story > task. Epics contain stories, stories contain tasks.`;


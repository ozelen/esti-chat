export type ChatMessage = {
  id: string;
  content: string;
  user: string;
  role: "user" | "assistant";
};

export type Message =
  | {
      type: "add";
      id: string;
      content: string;
      user: string;
      role: "user" | "assistant";
    }
  | {
      type: "update";
      id: string;
      content: string;
      user: string;
      role: "user" | "assistant";
    }
  | {
      type: "all";
      messages: ChatMessage[];
    }
  | {
      type: "db_sync";
      data: DatabaseState;
    }
  | {
      type: "command";
      command: string;
      args: string[];
    };

// Database entity types matching the schema
export type User = {
  id: number;
  username: string;
  email: string | null;
};

export type Tenant = {
  id: number;
  name: string;
  slug: string;
  created_at: Date;
  updated_at: Date;
  is_active: boolean;
};

export type Project = {
  id: number;
  tenant_id: number;
  name: string;
  slug: string;
  description: string;
  created_by_id: number | null;
  created_at: Date;
  updated_at: Date;
  is_active: boolean;
};

export type TaskType = {
  id: number;
  tenant_id: number;
  name: string;
  slug: string;
  description: string;
  is_active: boolean;
  order: number;
  created_at: Date;
  updated_at: Date;
};

export type ProjectTaskType = {
  id: number;
  tenant_id: number;
  project_id: number;
  task_type_id: number;
  is_enabled: boolean;
  created_at: Date;
  updated_at: Date;
};

export type Feature = {
  id: number;
  tenant_id: number;
  project_id: number;
  parent_id: number | null;
  feature_type: "epic" | "story" | "task";
  task_type_id: number | null;
  title: string;
  description: string;
  priority: number;
  status: string;
  estimate_best_case: number | null;
  estimate_likely: number | null;
  estimate_worst_case: number | null;
  created_by_id: number | null;
  created_at: Date;
  updated_at: Date;
};

export type Requirement = {
  id: number;
  tenant_id: number;
  feature_id: number;
  requirement_type: "functional" | "non-functional" | "constraint" | "business";
  title: string;
  description: string;
  acceptance_criteria: string;
  priority: number;
  is_satisfied: boolean;
  created_by_id: number | null;
  created_at: Date;
  updated_at: Date;
};

export type QualityAttributeCategory = {
  id: number;
  tenant_id: number;
  parent_id: number | null;
  name: string;
  description: string;
  order: number;
};

export type QualityAttributeScenario = {
  id: number;
  tenant_id: number;
  feature_id: number;
  category_id: number | null;
  name: string;
  description: string;
  stimulus: string;
  response: string;
  response_measure: string;
  environment: string;
  scenario: string;
  priority: number;
  is_critical: boolean;
  tradeoffs: string;
  created_by_id: number | null;
  created_at: Date;
  updated_at: Date;
};

// Complete database state
export type DatabaseState = {
  users: Record<number, User>;
  tenants: Record<number, Tenant>;
  projects: Record<number, Project>;
  taskTypes: Record<number, TaskType>;
  projectTaskTypes: Record<number, ProjectTaskType>;
  features: Record<number, Feature>;
  requirements: Record<number, Requirement>;
  qualityAttributeCategories: Record<number, QualityAttributeCategory>;
  qualityAttributeScenarios: Record<number, QualityAttributeScenario>;
};

export const names = [
  "Alice",
  "Bob",
  "Charlie",
  "David",
  "Eve",
  "Frank",
  "Grace",
  "Heidi",
  "Ivan",
  "Judy",
  "Kevin",
  "Linda",
  "Mallory",
  "Nancy",
  "Oscar",
  "Peggy",
  "Quentin",
  "Randy",
  "Steve",
  "Trent",
  "Ursula",
  "Victor",
  "Walter",
  "Xavier",
  "Yvonne",
  "Zoe",
];

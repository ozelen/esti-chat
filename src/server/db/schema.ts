import {
  int,
  real,
  sqliteTable,
  text,
  integer,
  index,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

// User table (simplified - you may want to extend this based on your auth setup)
// Defined first since it's referenced by other tables
export const usersTable = sqliteTable("auth_user", {
  id: int().primaryKey({ autoIncrement: true }),
  username: text("username").notNull().unique(),
  email: text("email"),
  // Add other user fields as needed
});

// Tenant table (from users app)
export const tenantsTable = sqliteTable("users_tenant", {
  id: int().primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  created_at: integer("created_at", { mode: "timestamp" }).notNull().$defaultFn(() => new Date()),
  updated_at: integer("updated_at", { mode: "timestamp" }).notNull().$defaultFn(() => new Date()),
  is_active: integer("is_active", { mode: "boolean" }).notNull().default(true),
});

export const tenantSlugIdx = index("tenant_slug_idx").on(tenantsTable.slug);
export const tenantIsActiveIdx = index("tenant_is_active_idx").on(tenantsTable.is_active);

// Project model
export const projectsTable = sqliteTable("projects_project", {
  id: int().primaryKey({ autoIncrement: true }),
  tenant_id: int("tenant_id").notNull().references(() => tenantsTable.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  slug: text("slug").notNull(),
  description: text("description").notNull().default(""),
  created_by_id: int("created_by_id").references(() => usersTable.id, { onDelete: "set null" }),
  created_at: integer("created_at", { mode: "timestamp" }).notNull().$defaultFn(() => new Date()),
  updated_at: integer("updated_at", { mode: "timestamp" }).notNull().$defaultFn(() => new Date()),
  is_active: integer("is_active", { mode: "boolean" }).notNull().default(true),
});

export const projectsTenantSlugIdx = uniqueIndex("projects_project_tenant_slug_idx").on(projectsTable.tenant_id, projectsTable.slug);
export const projectsTenantIsActiveIdx = index("projects_project_tenant_is_active_idx").on(projectsTable.tenant_id, projectsTable.is_active);
export const projectsCreatedByIdx = index("projects_project_created_by_idx").on(projectsTable.created_by_id);
export const projectsTenantIdx = index("projects_project_tenant_idx").on(projectsTable.tenant_id);

// TaskType model
export const taskTypesTable = sqliteTable("projects_tasktype", {
  id: int().primaryKey({ autoIncrement: true }),
  tenant_id: int("tenant_id").notNull().references(() => tenantsTable.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  slug: text("slug").notNull(),
  description: text("description").notNull().default(""),
  is_active: integer("is_active", { mode: "boolean" }).notNull().default(true),
  order: int("order").notNull().default(0),
  created_at: integer("created_at", { mode: "timestamp" }).notNull().$defaultFn(() => new Date()),
  updated_at: integer("updated_at", { mode: "timestamp" }).notNull().$defaultFn(() => new Date()),
});

export const taskTypesTenantSlugIdx = uniqueIndex("projects_tasktype_tenant_slug_idx").on(taskTypesTable.tenant_id, taskTypesTable.slug);
export const taskTypesTenantIsActiveOrderIdx = index("projects_tasktype_tenant_is_active_order_idx").on(taskTypesTable.tenant_id, taskTypesTable.is_active, taskTypesTable.order);
export const taskTypesTenantSlugIdx2 = index("projects_tasktype_tenant_slug_idx2").on(taskTypesTable.tenant_id, taskTypesTable.slug);
export const taskTypesTenantIdx = index("projects_tasktype_tenant_idx").on(taskTypesTable.tenant_id);

// ProjectTaskType through model
export const projectTaskTypesTable = sqliteTable("projects_projecttasktype", {
  id: int().primaryKey({ autoIncrement: true }),
  tenant_id: int("tenant_id").notNull().references(() => tenantsTable.id, { onDelete: "cascade" }),
  project_id: int("project_id").notNull().references(() => projectsTable.id, { onDelete: "cascade" }),
  task_type_id: int("task_type_id").notNull().references(() => taskTypesTable.id, { onDelete: "cascade" }),
  is_enabled: integer("is_enabled", { mode: "boolean" }).notNull().default(true),
  created_at: integer("created_at", { mode: "timestamp" }).notNull().$defaultFn(() => new Date()),
  updated_at: integer("updated_at", { mode: "timestamp" }).notNull().$defaultFn(() => new Date()),
});

export const projectTaskTypesTenantProjectTaskTypeIdx = uniqueIndex("projects_projecttasktype_tenant_project_task_type_idx").on(
  projectTaskTypesTable.tenant_id,
  projectTaskTypesTable.project_id,
  projectTaskTypesTable.task_type_id
);
export const projectTaskTypesTenantProjectIsEnabledIdx = index("projects_projecttasktype_tenant_project_is_enabled_idx").on(
  projectTaskTypesTable.tenant_id,
  projectTaskTypesTable.project_id,
  projectTaskTypesTable.is_enabled
);
export const projectTaskTypesProjectIsEnabledIdx = index("projects_projecttasktype_project_is_enabled_idx").on(
  projectTaskTypesTable.project_id,
  projectTaskTypesTable.is_enabled
);
export const projectTaskTypesTenantIdx = index("projects_projecttasktype_tenant_idx").on(projectTaskTypesTable.tenant_id);

// Feature model
export const featuresTable = sqliteTable("projects_feature", {
  id: int().primaryKey({ autoIncrement: true }),
  tenant_id: int("tenant_id").notNull().references(() => tenantsTable.id, { onDelete: "cascade" }),
  project_id: int("project_id").notNull().references(() => projectsTable.id, { onDelete: "cascade" }),
  parent_id: int("parent_id").references((): any => featuresTable.id, { onDelete: "cascade" }),
  feature_type: text("feature_type", { enum: ["epic", "story", "task"] }).notNull().default("story"),
  task_type_id: int("task_type_id").references(() => taskTypesTable.id, { onDelete: "restrict" }),
  title: text("title").notNull(),
  description: text("description").notNull().default(""),
  priority: int("priority").notNull().default(0),
  status: text("status").notNull().default("open"),
  estimate_best_case: real("estimate_best_case"),
  estimate_likely: real("estimate_likely"),
  estimate_worst_case: real("estimate_worst_case"),
  created_by_id: int("created_by_id").references(() => usersTable.id, { onDelete: "set null" }),
  created_at: integer("created_at", { mode: "timestamp" }).notNull().$defaultFn(() => new Date()),
  updated_at: integer("updated_at", { mode: "timestamp" }).notNull().$defaultFn(() => new Date()),
});

export const featuresProjectFeatureTypeIdx = index("projects_feature_project_feature_type_idx").on(featuresTable.project_id, featuresTable.feature_type);
export const featuresProjectStatusIdx = index("projects_feature_project_status_idx").on(featuresTable.project_id, featuresTable.status);
export const featuresParentIdx = index("projects_feature_parent_idx").on(featuresTable.parent_id);
export const featuresPriorityIdx = index("projects_feature_priority_idx").on(featuresTable.priority);
export const featuresTenantIdx = index("projects_feature_tenant_idx").on(featuresTable.tenant_id);

// Requirement model
export const requirementsTable = sqliteTable("projects_requirement", {
  id: int().primaryKey({ autoIncrement: true }),
  tenant_id: int("tenant_id").notNull().references(() => tenantsTable.id, { onDelete: "cascade" }),
  feature_id: int("feature_id").notNull().references(() => featuresTable.id, { onDelete: "cascade" }),
  requirement_type: text("requirement_type", {
    enum: ["functional", "non-functional", "constraint", "business"],
  }).notNull().default("functional"),
  title: text("title").notNull(),
  description: text("description").notNull(),
  acceptance_criteria: text("acceptance_criteria").notNull().default(""),
  priority: int("priority").notNull().default(0),
  is_satisfied: integer("is_satisfied", { mode: "boolean" }).notNull().default(false),
  created_by_id: int("created_by_id").references(() => usersTable.id, { onDelete: "set null" }),
  created_at: integer("created_at", { mode: "timestamp" }).notNull().$defaultFn(() => new Date()),
  updated_at: integer("updated_at", { mode: "timestamp" }).notNull().$defaultFn(() => new Date()),
});

export const requirementsFeatureRequirementTypeIdx = index("projects_requirement_feature_requirement_type_idx").on(
  requirementsTable.feature_id,
  requirementsTable.requirement_type
);
export const requirementsFeatureIsSatisfiedIdx = index("projects_requirement_feature_is_satisfied_idx").on(
  requirementsTable.feature_id,
  requirementsTable.is_satisfied
);
export const requirementsPriorityIdx = index("projects_requirement_priority_idx").on(requirementsTable.priority);
export const requirementsTenantIdx = index("projects_requirement_tenant_idx").on(requirementsTable.tenant_id);

// QualityAttributeCategory model
export const qualityAttributeCategoriesTable = sqliteTable("projects_qualityattributecategory", {
  id: int().primaryKey({ autoIncrement: true }),
  tenant_id: int("tenant_id").notNull().references(() => tenantsTable.id, { onDelete: "cascade" }),
  parent_id: int("parent_id").references((): any => qualityAttributeCategoriesTable.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  description: text("description").notNull().default(""),
  order: int("order").notNull().default(0),
});

export const qualityAttributeCategoriesTenantParentNameIdx = uniqueIndex("projects_qualityattributecategory_tenant_parent_name_idx").on(
  qualityAttributeCategoriesTable.tenant_id,
  qualityAttributeCategoriesTable.parent_id,
  qualityAttributeCategoriesTable.name
);
export const qualityAttributeCategoriesTenantOrderIdx = index("projects_qualityattributecategory_tenant_order_idx").on(qualityAttributeCategoriesTable.tenant_id, qualityAttributeCategoriesTable.order);
export const qualityAttributeCategoriesParentIdx = index("projects_qualityattributecategory_parent_idx").on(qualityAttributeCategoriesTable.parent_id);
export const qualityAttributeCategoriesTenantIdx = index("projects_qualityattributecategory_tenant_idx").on(qualityAttributeCategoriesTable.tenant_id);

// QualityAttributeScenario model
export const qualityAttributeScenariosTable = sqliteTable("projects_qualityattributescenario", {
  id: int().primaryKey({ autoIncrement: true }),
  tenant_id: int("tenant_id").notNull().references(() => tenantsTable.id, { onDelete: "cascade" }),
  feature_id: int("feature_id").notNull().references(() => featuresTable.id, { onDelete: "cascade" }),
  category_id: int("category_id").references(() => qualityAttributeCategoriesTable.id, { onDelete: "set null" }),
  name: text("name").notNull(),
  description: text("description").notNull().default(""),
  stimulus: text("stimulus").notNull().default(""),
  response: text("response").notNull().default(""),
  response_measure: text("response_measure").notNull().default(""),
  environment: text("environment").notNull().default(""),
  scenario: text("scenario").notNull().default(""),
  priority: int("priority").notNull().default(0),
  is_critical: integer("is_critical", { mode: "boolean" }).notNull().default(false),
  tradeoffs: text("tradeoffs").notNull().default(""),
  created_by_id: int("created_by_id").references(() => usersTable.id, { onDelete: "set null" }),
  created_at: integer("created_at", { mode: "timestamp" }).notNull().$defaultFn(() => new Date()),
  updated_at: integer("updated_at", { mode: "timestamp" }).notNull().$defaultFn(() => new Date()),
});

export const qualityAttributeScenariosFeatureCategoryIdx = index("projects_qualityattributescenario_feature_category_idx").on(
  qualityAttributeScenariosTable.feature_id,
  qualityAttributeScenariosTable.category_id
);
export const qualityAttributeScenariosFeatureIsCriticalIdx = index("projects_qualityattributescenario_feature_is_critical_idx").on(
  qualityAttributeScenariosTable.feature_id,
  qualityAttributeScenariosTable.is_critical
);
export const qualityAttributeScenariosPriorityIdx = index("projects_qualityattributescenario_priority_idx").on(qualityAttributeScenariosTable.priority);
export const qualityAttributeScenariosTenantIdx = index("projects_qualityattributescenario_tenant_idx").on(qualityAttributeScenariosTable.tenant_id);

// Changelog model
export const changelogTable = sqliteTable("projects_changelog", {
  id: text("id").primaryKey(), // UUID stored as text
  tenant_id: int("tenant_id").notNull().references(() => tenantsTable.id, { onDelete: "cascade" }),
  entity_type: text("entity_type").notNull(), // Project, Feature, User, etc.
  entity_id: int("entity_id").notNull(),
  by: text("by").notNull(), // username who made the change
  revised_by: text("revised_by"), // username who changed status
  status: text("status", { enum: ["new", "approved", "rejected", "reverted"] }).notNull().default("new"),
  payload: text("payload").notNull().default("{}"), // JSON change delta stored as text
  previous: text("previous").notNull().default("{}"), // JSON snapshot of previous version stored as text
  created_at: integer("created_at", { mode: "timestamp" }).notNull().$defaultFn(() => new Date()),
  updated_at: integer("updated_at", { mode: "timestamp" }).notNull().$defaultFn(() => new Date()),
});

export const changelogEntityIdx = index("projects_changelog_entity_idx").on(changelogTable.entity_type, changelogTable.entity_id);
export const changelogStatusIdx = index("projects_changelog_status_idx").on(changelogTable.status);
export const changelogTenantIdx = index("projects_changelog_tenant_idx").on(changelogTable.tenant_id);
export const changelogByIdx = index("projects_changelog_by_idx").on(changelogTable.by);
export const changelogCreatedAtIdx = index("projects_changelog_created_at_idx").on(changelogTable.created_at);

// Architecture Agent Tables
export const architecturalProblemsTable = sqliteTable("architectural_problems", {
  id: int().primaryKey({ autoIncrement: true }),
  project_id: int("project_id").notNull().references(() => projectsTable.id, { onDelete: "cascade" }),
  context: text("context").notNull(), // Context of the problem
  scope: text("scope").notNull(), // Scope of the problem
  created_at: integer("created_at", { mode: "timestamp" }).notNull().$defaultFn(() => new Date()),
  updated_at: integer("updated_at", { mode: "timestamp" }).notNull().$defaultFn(() => new Date()),
});

export const architecturalProblemsProjectIdx = index("architectural_problems_project_idx").on(architecturalProblemsTable.project_id);

export const architecturalSolutionsTable = sqliteTable("architectural_solutions", {
  id: int().primaryKey({ autoIncrement: true }),
  problem_id: int("problem_id").notNull().references(() => architecturalProblemsTable.id, { onDelete: "cascade" }),
  proposal: text("proposal").notNull(), // The proposed solution
  status: text("status", { enum: ["new", "accepted", "rejected"] }).notNull().default("new"),
  revised_by: text("revised_by"), // Username who changed status
  created_at: integer("created_at", { mode: "timestamp" }).notNull().$defaultFn(() => new Date()),
  updated_at: integer("updated_at", { mode: "timestamp" }).notNull().$defaultFn(() => new Date()),
});

export const architecturalSolutionsProblemIdx = index("architectural_solutions_problem_idx").on(architecturalSolutionsTable.problem_id);
export const architecturalSolutionsStatusIdx = index("architectural_solutions_status_idx").on(architecturalSolutionsTable.status);

export const architecturalClarificationsTable = sqliteTable("architectural_clarifications", {
  id: int().primaryKey({ autoIncrement: true }),
  problem_id: int("problem_id").notNull().references(() => architecturalProblemsTable.id, { onDelete: "cascade" }),
  answered_by: text("answered_by").notNull(), // Username or "agent"
  question: text("question").notNull(),
  answer: text("answer").notNull(),
  date: integer("date", { mode: "timestamp" }).notNull().$defaultFn(() => new Date()),
});

export const architecturalClarificationsProblemIdx = index("architectural_clarifications_problem_idx").on(architecturalClarificationsTable.problem_id);

export const architecturalDecisionsTable = sqliteTable("architectural_decisions", {
  id: int().primaryKey({ autoIncrement: true }),
  project_id: int("project_id").notNull().references(() => projectsTable.id, { onDelete: "cascade" }),
  tag: text("tag").notNull().unique(), // A unique, persistent identifier
  gist: text("gist").notNull(), // A brief summary of the requirement or area addressed
  requirement: text("requirement").notNull(), // The text that details the requirement itself
  rationale: text("rationale").notNull(), // The reasoning that justifies the requirement
  priority: text("priority"), // A statement of priority and claim on resources
  stakeholders: text("stakeholders"), // Parties materially affected by the requirement
  status: text("status").notNull().default("draft"), // The status of the requirement (draft, reviewed, committed, etc.)
  owner: text("owner"), // The person responsible for implementing the requirement
  author: text("author").notNull(), // The person that wrote the requirement
  revision: int("revision").notNull().default(1), // A version number for the statement
  date: integer("date", { mode: "timestamp" }).notNull().$defaultFn(() => new Date()), // The date of the most recent revision
  assumptions: text("assumptions"), // Anything that could cause problems if untrue now or later
  risks: text("risks"), // Anything that could cause malfunction, delay, or other negative impacts
  defined: text("defined"), // The definition of a term (better to use a glossary)
  created_at: integer("created_at", { mode: "timestamp" }).notNull().$defaultFn(() => new Date()),
  updated_at: integer("updated_at", { mode: "timestamp" }).notNull().$defaultFn(() => new Date()),
});

export const architecturalDecisionsProjectIdx = index("architectural_decisions_project_idx").on(architecturalDecisionsTable.project_id);
export const architecturalDecisionsTagIdx = index("architectural_decisions_tag_idx").on(architecturalDecisionsTable.tag);
export const architecturalDecisionsStatusIdx = index("architectural_decisions_status_idx").on(architecturalDecisionsTable.status);

export interface Command {
  name: string;
  description: string;
  usage: string;
  args: Array<{
    name: string;
    required: boolean;
    description: string;
  }>;
  context?: "global" | "project" | "feature"; // When this command is available
}

// Global commands (available everywhere)
const globalCommands: Command[] = [
  {
    name: "create_project",
    description: "Create a new project",
    usage: "/create_project <project_name>",
    context: "global",
    args: [
      {
        name: "project_name",
        required: true,
        description: "The name of the project to create",
      },
    ],
  },
  {
    name: "delete_project",
    description: "Delete a project by name",
    usage: "/delete_project <project_name>",
    context: "global",
    args: [
      {
        name: "project_name",
        required: true,
        description: "The name of the project to delete",
      },
    ],
  },
];

// Project-level commands (available when a project is selected)
const projectCommands: Command[] = [
  {
    name: "create_feature",
    description: "Create a new epic in the current project",
    usage: "/create_feature <feature_title>",
    context: "project",
    args: [
      {
        name: "feature_title",
        required: true,
        description: "The title of the epic to create",
      },
    ],
  },
  {
    name: "create_epic",
    description: "Create a new epic in the current project",
    usage: "/create_epic <epic_title>",
    context: "project",
    args: [
      {
        name: "epic_title",
        required: true,
        description: "The title of the epic to create",
      },
    ],
  },
  {
    name: "create_story",
    description: "Create a new story in the current epic",
    usage: "/create_story <story_title>",
    context: "feature",
    args: [
      {
        name: "story_title",
        required: true,
        description: "The title of the story to create",
      },
    ],
  },
  {
    name: "create_task",
    description: "Create a new task in the current story",
    usage: "/create_task <task_title>",
    context: "feature",
    args: [
      {
        name: "task_title",
        required: true,
        description: "The title of the task to create",
      },
    ],
  },
  {
    name: "add_task_type",
    description: "Add a task type to the current project (creates task type if it doesn't exist)",
    usage: "/add_task_type <task_type_name>",
    context: "project",
    args: [
      {
        name: "task_type_name",
        required: true,
        description: "The name of the task type (e.g., Web, Mobile, Backend, Design)",
      },
    ],
  },
  {
    name: "connect_task_type",
    description: "Connect a task type to the current project (alias for /add_task_type)",
    usage: "/connect_task_type <task_type_name>",
    context: "project",
    args: [
      {
        name: "task_type_name",
        required: true,
        description: "The name of the task type (e.g., Web, Mobile, Backend, Design)",
      },
    ],
  },
];

// Alias commands
const aliasCommands: Command[] = [
  {
    name: "create",
    description: "Create a new project (alias for /create_project)",
    usage: "/create <project_name>",
    context: "global",
    args: [
      {
        name: "project_name",
        required: true,
        description: "The name of the project to create",
      },
    ],
  },
  {
    name: "delete",
    description: "Delete a project by name (alias for /delete_project)",
    usage: "/delete <project_name>",
    context: "global",
    args: [
      {
        name: "project_name",
        required: true,
        description: "The name of the project to delete",
      },
    ],
  },
];

export const allCommands: Command[] = [...globalCommands, ...projectCommands, ...aliasCommands];

// Get available commands based on context
export function getAvailableCommands(
  hasProject: boolean,
  hasFeature: boolean
): Command[] {
  const available: Command[] = [];

  // Always include global commands
  available.push(...globalCommands, ...aliasCommands);

  // Add project-level commands if a project is selected
  if (hasProject) {
    available.push(
      ...projectCommands.filter((cmd) => cmd.context === "project")
    );
  }

  // Add feature-level commands if a feature is selected
  if (hasFeature) {
    available.push(
      ...projectCommands.filter((cmd) => cmd.context === "feature")
    );
  }

  return available;
}

export function parseCommand(input: string): { command: string; args: string[] } | null {
  const trimmed = input.trim();
  if (!trimmed.startsWith("/")) {
    return null;
  }

  const parts = trimmed.slice(1).split(/\s+/);
  const command = parts[0];
  const args = parts.slice(1);

  return { command, args };
}

export function getCommandSuggestions(
  input: string,
  availableCommands: Command[]
): Command[] {
  if (!input.startsWith("/")) {
    return [];
  }

  const query = input.slice(1).toLowerCase();
  if (!query) {
    return availableCommands;
  }

  return availableCommands.filter(
    (cmd) =>
      cmd.name.toLowerCase().startsWith(query) ||
      cmd.description.toLowerCase().includes(query)
  );
}


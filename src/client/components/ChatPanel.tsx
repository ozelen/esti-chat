import React, { useState, useRef, useEffect } from "react";
import { usePartySocket } from "partysocket/react";
import {
  Box,
  Paper,
  TextField,
  IconButton,
  List,
  ListItem,
  ListItemText,
  Typography,
  Divider,
  Tooltip,
  Popper,
  Paper as MuiPaper,
  ClickAwayListener,
  MenuList,
  MenuItem,
} from "@mui/material";
import SendIcon from "@mui/icons-material/Send";
import LightModeIcon from "@mui/icons-material/LightMode";
import DarkModeIcon from "@mui/icons-material/DarkMode";
import CheckCircleIcon from "@mui/icons-material/CheckCircle";
import CancelIcon from "@mui/icons-material/Cancel";
import UndoIcon from "@mui/icons-material/Undo";
import { nanoid } from "nanoid";
import { names, type ChatMessage, type Message, type Changelog } from "../../shared";
import { store } from "../store";
import { syncAllFromDatabase } from "../store/slices/syncSlice";
import { useThemeMode } from "../contexts/ThemeContext";
import {
  parseCommand,
  getCommandSuggestions,
  getAvailableCommands,
  type Command,
} from "../utils/commands";
import { useSelection } from "../contexts/SelectionContext";
import { useSelector } from "react-redux";
import { RootState } from "../store";
import { Chip, ListItemSecondaryAction } from "@mui/material";

interface ChatPanelProps {
  room: string;
}

export function ChatPanel({ room }: ChatPanelProps) {
  const [name] = useState(names[Math.floor(Math.random() * names.length)]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [inputValue, setInputValue] = useState("");
  const [commandSuggestions, setCommandSuggestions] = useState<Command[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [selectedSuggestionIndex, setSelectedSuggestionIndex] = useState(0);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const suggestionsRef = useRef<HTMLDivElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const messagesContainerRef = useRef<HTMLDivElement>(null);
  const { mode, toggleMode } = useThemeMode();
  const { selectedProject, selectedFeature } = useSelection();
  const changelogs = useSelector((state: RootState) => state.changelogs.entities);

  const socket = usePartySocket({
    party: "chat",
    room,
    onMessage: (evt) => {
      const message = JSON.parse(evt.data as string) as Message;
      if (message.type === "add") {
        const foundIndex = messages.findIndex((m) => m.id === message.id);
        if (foundIndex === -1) {
          setMessages((messages) => [
            ...messages,
            {
              id: message.id,
              content: message.content,
              user: message.user,
              role: message.role,
              timestamp: message.timestamp ? (typeof message.timestamp === 'string' ? new Date(message.timestamp) : message.timestamp) : new Date(),
            },
          ]);
        } else {
          setMessages((messages) => {
            return messages
              .slice(0, foundIndex)
              .concat({
                id: message.id,
                content: message.content,
                user: message.user,
                role: message.role,
                timestamp: message.timestamp ? (typeof message.timestamp === 'string' ? new Date(message.timestamp) : message.timestamp) : new Date(), // Preserve timestamp if available
              })
              .concat(messages.slice(foundIndex + 1));
          });
        }
      } else if (message.type === "update") {
        setMessages((messages) =>
          messages.map((m) =>
            m.id === message.id
              ? {
                  id: message.id,
                  content: message.content,
                  user: message.user,
                  role: message.role,
                  timestamp: message.timestamp ? (typeof message.timestamp === 'string' ? new Date(message.timestamp) : message.timestamp) : (m.timestamp || new Date()), // Preserve timestamp
                }
              : m,
          ),
        );
      } else if (message.type === "db_sync") {
        // Sync Redux store with database state
        console.log("[Client] Received db_sync message, syncing Redux store");
        console.log("[Client] Features count before sync:", Object.keys(store.getState().features.entities).length);
        store.dispatch(syncAllFromDatabase(message.data));
        console.log("[Client] Features count after sync:", Object.keys(store.getState().features.entities).length);
        console.log("[Client] Features in sync:", Object.values(message.data.features).map(f => `"${f.title}" (id=${f.id})`).join(", "));
      } else if (message.type === "all") {
        setMessages(message.messages || []);
      }
    },
  });

  // Get available commands based on context
  const availableCommands = React.useMemo(
    () => getAvailableCommands(!!selectedProject, !!selectedFeature),
    [selectedProject, selectedFeature]
  );

  // Combine messages and changelogs, sorted by creation time
  const combinedMessages = React.useMemo(() => {
    // Get all changelog timestamps to find the time range
    const changelogTimestamps = Object.values(changelogs).map(c => new Date(c.created_at).getTime());
    const minChangelogTime = changelogTimestamps.length > 0 ? Math.min(...changelogTimestamps) : Date.now();
    const maxChangelogTime = changelogTimestamps.length > 0 ? Math.max(...changelogTimestamps) : Date.now();
    
    // Convert messages to unified format with timestamp
    // Use message timestamp if available, otherwise use current time (messages are in chronological order)
    const messageItems = messages.map((msg, index) => ({
      id: msg.id,
      type: "message" as const,
      user: msg.user,
      content: msg.content,
      role: msg.role,
      // Use message timestamp if available, otherwise use a timestamp based on order
      timestamp: msg.timestamp || new Date(Date.now() - (messages.length - index) * 1000),
      isChangelog: false,
    }));

    // Convert changelogs to unified format
    const changelogItems = Object.values(changelogs).map(changelog => {
      // Parse payload to get change details
      let changeText = "";
      try {
        const payload = JSON.parse(changelog.payload);
        if (payload.name) {
          changeText = `name: ${payload.name}`;
        } else if (payload.description !== undefined) {
          changeText = `description: ${payload.description}`;
        } else if (payload.title) {
          changeText = `title: ${payload.title}`;
        } else if (payload._deleted) {
          changeText = "deleted";
        } else {
          changeText = JSON.stringify(payload);
        }
      } catch {
        changeText = changelog.payload;
      }

      // Format message based on status
      let messageContent = "";
      if (changelog.status === "new") {
        messageContent = `${changelog.by} ${changelog.entity_type === "Project" ? "added" : "created"} ${changelog.entity_type} ${changeText}`;
      } else if (changelog.status === "approved") {
        messageContent = `${changelog.by} changed ${changelog.entity_type} ${changeText}`;
      } else {
        messageContent = `${changelog.by} ${changelog.status} ${changelog.entity_type} ${changeText}`;
      }

      return {
        id: `changelog-${changelog.id}`,
        type: "changelog" as const,
        user: changelog.by,
        content: messageContent,
        role: "assistant" as const,
        timestamp: new Date(changelog.created_at),
        isChangelog: true,
        changelog, // Keep reference to original changelog for actions
      };
    });

    // Combine and sort by timestamp (oldest first)
    return [...messageItems, ...changelogItems].sort((a, b) => 
      a.timestamp.getTime() - b.timestamp.getTime()
    );
  }, [messages, changelogs]);

  // Auto-scroll to bottom when messages change
  React.useEffect(() => {
    if (messagesContainerRef.current) {
      messagesContainerRef.current.scrollTo({
        top: messagesContainerRef.current.scrollHeight,
        behavior: "smooth",
      });
    }
  }, [combinedMessages]);

  const handleInputChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const value = e.target.value;
    setInputValue(value);

    // Show command suggestions when typing "/"
    if (value.startsWith("/")) {
      const suggestions = getCommandSuggestions(value, availableCommands);
      setCommandSuggestions(suggestions);
      setShowSuggestions(suggestions.length > 0);
      setSelectedSuggestionIndex(0);
    } else {
      setShowSuggestions(false);
      setCommandSuggestions([]);
    }
  };

  const handleSuggestionSelect = (command: Command) => {
    const usage = command.usage.split(" ");
    setInputValue(usage[0] + " "); // Set to "/command_name "
    setShowSuggestions(false);
    inputRef.current?.focus();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (showSuggestions && commandSuggestions.length > 0) {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setSelectedSuggestionIndex((prev) =>
          prev < commandSuggestions.length - 1 ? prev + 1 : prev
        );
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setSelectedSuggestionIndex((prev) => (prev > 0 ? prev - 1 : 0));
      } else if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        handleSuggestionSelect(commandSuggestions[selectedSuggestionIndex]);
      } else if (e.key === "Escape") {
        setShowSuggestions(false);
      }
    } else if (e.key === "Enter" && !e.shiftKey) {
      // Submit on Enter (without Shift), allow new lines with Shift+Enter
      e.preventDefault();
      handleSubmit(e as any);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputValue.trim()) return;

    const trimmedInput = inputValue.trim();
    setShowSuggestions(false);

    // Check if it's a command
    const parsed = parseCommand(trimmedInput);
    if (parsed) {
      // Handle command
      if (parsed.command === "create_project" || parsed.command === "create") {
        const projectName = parsed.args.join(" ").trim();
        if (!projectName) {
          // Show error message
          const errorMessage: ChatMessage = {
            id: nanoid(8),
            content: "Error: Project name is required. Usage: /create_project <project_name>",
            user: "System",
            role: "assistant",
          };
          setMessages((messages) => [...messages, errorMessage]);
          setInputValue("");
          return;
        }

        // Send command message (always use create_project internally)
        socket.send(
          JSON.stringify({
            type: "command",
            command: "create_project",
            args: [projectName],
            username: name,
          } satisfies Message),
        );

        // Add user message showing the command
        const chatMessage: ChatMessage = {
          id: nanoid(8),
          content: trimmedInput,
          user: name,
          role: "user",
        };
        setMessages((messages) => [...messages, chatMessage]);
        setInputValue("");
        return;
      } else if (parsed.command === "delete_project" || parsed.command === "delete") {
        const projectName = parsed.args.join(" ").trim();
        if (!projectName) {
          // Show error message
          const errorMessage: ChatMessage = {
            id: nanoid(8),
            content: "Error: Project name is required. Usage: /delete_project <project_name>",
            user: "System",
            role: "assistant",
          };
          setMessages((messages) => [...messages, errorMessage]);
          setInputValue("");
          return;
        }

        // Send command message (always use delete_project internally)
        socket.send(
          JSON.stringify({
            type: "command",
            command: "delete_project",
            args: [projectName],
            username: name,
          } satisfies Message),
        );

        // Add user message showing the command
        const chatMessage: ChatMessage = {
          id: nanoid(8),
          content: trimmedInput,
          user: name,
          role: "user",
        };
        setMessages((messages) => [...messages, chatMessage]);
        setInputValue("");
        return;
      } else if (
        parsed.command === "create_feature" ||
        parsed.command === "create_epic"
      ) {
        const featureTitle = parsed.args.join(" ").trim();
        if (!featureTitle) {
          const errorMessage: ChatMessage = {
            id: nanoid(8),
            content: "Error: Feature title is required. Usage: /create_feature <feature_title>",
            user: "System",
            role: "assistant",
          };
          setMessages((messages) => [...messages, errorMessage]);
          setInputValue("");
          return;
        }

        if (!selectedProject) {
          const errorMessage: ChatMessage = {
            id: nanoid(8),
            content: "Error: No project selected. Please navigate to a project first.",
            user: "System",
            role: "assistant",
          };
          setMessages((messages) => [...messages, errorMessage]);
          setInputValue("");
          return;
        }

        // Create epic at project level
        socket.send(
          JSON.stringify({
            type: "command",
            command: "create_feature",
            args: [featureTitle, selectedProject.id.toString(), "epic"],
            username: name,
          } satisfies Message),
        );

        const chatMessage: ChatMessage = {
          id: nanoid(8),
          content: trimmedInput,
          user: name,
          role: "user",
        };
        setMessages((messages) => [...messages, chatMessage]);
        setInputValue("");
        return;
      } else if (parsed.command === "create_story") {
        const storyTitle = parsed.args.join(" ").trim();
        if (!storyTitle) {
          const errorMessage: ChatMessage = {
            id: nanoid(8),
            content: "Error: Story title is required. Usage: /create_story <story_title>",
            user: "System",
            role: "assistant",
          };
          setMessages((messages) => [...messages, errorMessage]);
          setInputValue("");
          return;
        }

        if (!selectedProject) {
          const errorMessage: ChatMessage = {
            id: nanoid(8),
            content: "Error: No project selected. Please navigate to a project first.",
            user: "System",
            role: "assistant",
          };
          setMessages((messages) => [...messages, errorMessage]);
          setInputValue("");
          return;
        }

        if (!selectedFeature) {
          const errorMessage: ChatMessage = {
            id: nanoid(8),
            content: "Error: No epic selected. Please select an epic first.",
            user: "System",
            role: "assistant",
          };
          setMessages((messages) => [...messages, errorMessage]);
          setInputValue("");
          return;
        }

        // Create story under selected feature (epic)
        socket.send(
          JSON.stringify({
            type: "command",
            command: "create_feature",
            args: [
              storyTitle,
              selectedProject.id.toString(),
              "story",
              selectedFeature.id.toString(),
            ],
            username: name,
          } satisfies Message),
        );

        const chatMessage: ChatMessage = {
          id: nanoid(8),
          content: trimmedInput,
          user: name,
          role: "user",
        };
        setMessages((messages) => [...messages, chatMessage]);
        setInputValue("");
        return;
      } else if (parsed.command === "create_task") {
        const taskTitle = parsed.args.join(" ").trim();
        if (!taskTitle) {
          const errorMessage: ChatMessage = {
            id: nanoid(8),
            content: "Error: Task title is required. Usage: /create_task <task_title>",
            user: "System",
            role: "assistant",
          };
          setMessages((messages) => [...messages, errorMessage]);
          setInputValue("");
          return;
        }

        if (!selectedProject) {
          const errorMessage: ChatMessage = {
            id: nanoid(8),
            content: "Error: No project selected. Please navigate to a project first.",
            user: "System",
            role: "assistant",
          };
          setMessages((messages) => [...messages, errorMessage]);
          setInputValue("");
          return;
        }

        if (!selectedFeature) {
          const errorMessage: ChatMessage = {
            id: nanoid(8),
            content: "Error: No story selected. Please select a story first.",
            user: "System",
            role: "assistant",
          };
          setMessages((messages) => [...messages, errorMessage]);
          setInputValue("");
          return;
        }

        // Create task under selected feature (story)
        socket.send(
          JSON.stringify({
            type: "command",
            command: "create_feature",
            args: [
              taskTitle,
              selectedProject.id.toString(),
              "task",
              selectedFeature.id.toString(),
            ],
          } satisfies Message),
        );

        const chatMessage: ChatMessage = {
          id: nanoid(8),
          content: trimmedInput,
          user: name,
          role: "user",
        };
        setMessages((messages) => [...messages, chatMessage]);
        setInputValue("");
        return;
      } else if (
        parsed.command === "add_task_type" ||
        parsed.command === "connect_task_type"
      ) {
        const taskTypeName = parsed.args.join(" ").trim();
        if (!taskTypeName) {
          const errorMessage: ChatMessage = {
            id: nanoid(8),
            content: "Error: Task type name is required. Usage: /add_task_type <task_type_name>",
            user: "System",
            role: "assistant",
          };
          setMessages((messages) => [...messages, errorMessage]);
          setInputValue("");
          return;
        }

        if (!selectedProject) {
          const errorMessage: ChatMessage = {
            id: nanoid(8),
            content: "Error: No project selected. Please navigate to a project first.",
            user: "System",
            role: "assistant",
          };
          setMessages((messages) => [...messages, errorMessage]);
          setInputValue("");
          return;
        }

        // Send command message
        socket.send(
          JSON.stringify({
            type: "command",
            command: "add_task_type",
            args: [taskTypeName, selectedProject.id.toString()],
            username: name,
          } satisfies Message),
        );

        const chatMessage: ChatMessage = {
          id: nanoid(8),
          content: trimmedInput,
          user: name,
          role: "user",
        };
        setMessages((messages) => [...messages, chatMessage]);
        setInputValue("");
        return;
      } else {
        // Unknown command
        const errorMessage: ChatMessage = {
          id: nanoid(8),
          content: `Unknown command: /${parsed.command}. Type "/" to see available commands.`,
          user: "System",
          role: "assistant",
        };
        setMessages((messages) => [...messages, errorMessage]);
        setInputValue("");
        return;
      }
    }

    // Regular chat message
    const chatMessage: ChatMessage = {
      id: nanoid(8),
      content: trimmedInput,
      user: name,
      role: "user",
    };
    setMessages((messages) => [...messages, chatMessage]);

    const messageToSend = {
      type: "add" as const,
      ...chatMessage,
      selectedProjectId: selectedProject?.id,
      selectedFeatureId: selectedFeature?.id,
    };
    
    // Log for debugging
    console.log("[ChatPanel] Sending message with context:", {
      selectedProjectId: selectedProject?.id,
      selectedProjectName: selectedProject?.name,
      selectedFeatureId: selectedFeature?.id,
    });
    
    socket.send(JSON.stringify(messageToSend satisfies Message));

    setInputValue("");
  };

  // Handle changelog actions
  const handleChangelogAction = (changelogId: string, action: "approve" | "reject" | "revert") => {
    socket.send(
      JSON.stringify({
        type: "command",
        command: action === "revert" ? "revert_changelog" : "update_changelog_status",
        args: [changelogId, action === "approve" ? "approved" : action === "reject" ? "rejected" : "reverted"],
        username: name,
      } satisfies Message),
    );
  };

  return (
    <Paper
      sx={{
        height: "100vh",
        display: "flex",
        flexDirection: "column",
        borderRadius: 0,
      }}
      elevation={3}
    >
      {/* Chat Header */}
      <Box
        sx={{
          p: 2,
          borderBottom: 1,
          borderColor: "divider",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
        }}
      >
        <Typography variant="h6" component="div" sx={{ fontSize: "1.5rem", fontWeight: 600 }}>
          Chat
        </Typography>
        <Tooltip title={mode === "light" ? "Switch to dark mode" : "Switch to light mode"}>
          <IconButton onClick={toggleMode} color="inherit" size="small">
            {mode === "light" ? <DarkModeIcon /> : <LightModeIcon />}
          </IconButton>
        </Tooltip>
      </Box>

      {/* Messages List */}
      <Box
        ref={messagesContainerRef}
        sx={{
          flex: 1,
          overflow: "auto",
          p: 1,
        }}
      >
        <List>
          {combinedMessages.map((item) => (
            <ListItem key={item.id} alignItems="flex-start" sx={{ py: 2 }}>
              <ListItemText
                primary={
                  <Typography 
                    variant="subtitle2" 
                    color="primary"
                    sx={{ fontSize: "1.1rem", fontWeight: 600, mb: 0.75 }}
                  >
                    {item.user}
                  </Typography>
                }
                secondary={
                  <Box sx={{ display: "flex", alignItems: "center", gap: 1, flexWrap: "wrap" }}>
                    <Typography 
                      variant="body1" 
                      color="text.primary"
                      sx={{ fontSize: "1.05rem", lineHeight: 1.6 }}
                    >
                      {item.content}
                    </Typography>
                    {item.isChangelog && item.type === "changelog" && (
                      <>
                        {item.changelog.status === "new" && (
                          <>
                            <IconButton
                              size="small"
                              color="success"
                              onClick={() => handleChangelogAction(item.changelog.id, "approve")}
                              title="Accept"
                              sx={{ ml: "auto" }}
                            >
                              <CheckCircleIcon fontSize="small" />
                            </IconButton>
                            <IconButton
                              size="small"
                              color="error"
                              onClick={() => handleChangelogAction(item.changelog.id, "reject")}
                              title="Reject"
                            >
                              <CancelIcon fontSize="small" />
                            </IconButton>
                          </>
                        )}
                        {item.changelog.status === "approved" && (
                          <IconButton
                            size="small"
                            color="warning"
                            onClick={() => handleChangelogAction(item.changelog.id, "revert")}
                            title="Revert"
                            sx={{ ml: "auto" }}
                          >
                            <UndoIcon fontSize="small" />
                          </IconButton>
                        )}
                      </>
                    )}
                  </Box>
                }
              />
            </ListItem>
          ))}
          
          <div ref={messagesEndRef} />
        </List>
      </Box>

      <Divider />

      {/* Input Form */}
      <Box component="form" onSubmit={handleSubmit} sx={{ p: 2, position: "relative" }}>
        <Box sx={{ display: "flex", gap: 1 }}>
          <Box sx={{ position: "relative", flex: 1 }}>
            <TextField
              inputRef={inputRef}
              fullWidth
              multiline
              minRows={1}
              maxRows={10}
              placeholder={`Hello ${name}! Type "/" for commands...`}
              value={inputValue}
              onChange={handleInputChange}
              onKeyDown={handleKeyDown}
              autoComplete="off"
              variant="outlined"
              sx={(theme) => ({
                "& .MuiOutlinedInput-root": {
                  backgroundColor: theme.palette.mode === "dark" 
                    ? theme.palette.grey[800] 
                    : theme.palette.background.paper,
                  "& fieldset": {
                    borderColor: theme.palette.divider,
                  },
                  "&:hover": {
                    backgroundColor: theme.palette.mode === "dark" 
                      ? theme.palette.grey[800] 
                      : theme.palette.background.paper,
                    "& fieldset": {
                      borderColor: theme.palette.divider,
                    },
                  },
                  "&.Mui-focused": {
                    backgroundColor: theme.palette.mode === "dark" 
                      ? theme.palette.grey[800] 
                      : theme.palette.background.paper,
                    "& fieldset": {
                      borderColor: theme.palette.primary.main,
                    },
                  },
                },
                "& .MuiOutlinedInput-input": {
                  fontSize: "1.1rem",
                  padding: "12px 14px",
                  color: theme.palette.text.primary,
                  backgroundColor: "transparent",
                  resize: "vertical",
                  "&::placeholder": {
                    color: theme.palette.text.secondary,
                    opacity: 1,
                  },
                },
                "& .MuiInputBase-input": {
                  fontSize: "1.1rem",
                  padding: "12px 14px",
                  color: theme.palette.text.primary,
                  backgroundColor: "transparent !important",
                  resize: "vertical",
                  "&::placeholder": {
                    color: theme.palette.text.secondary,
                    opacity: 1,
                  },
                },
              })}
            />
          {/* Command Suggestions */}
          <Popper
            open={showSuggestions && commandSuggestions.length > 0}
            anchorEl={inputRef.current}
            placement="top-start"
            sx={{ zIndex: 1300, width: inputRef.current?.offsetWidth }}
          >
            <ClickAwayListener onClickAway={() => setShowSuggestions(false)}>
              <MuiPaper
                elevation={8}
                sx={{
                  maxHeight: 300,
                  overflow: "auto",
                  width: "100%",
                  mt: 1,
                }}
              >
                <MenuList>
                  {commandSuggestions.map((cmd, index) => (
                    <MenuItem
                      key={cmd.name}
                      selected={index === selectedSuggestionIndex}
                      onClick={() => handleSuggestionSelect(cmd)}
                      sx={{
                        flexDirection: "column",
                        alignItems: "flex-start",
                        py: 1.5,
                      }}
                    >
                      <Typography variant="body1" fontWeight={600}>
                        {cmd.usage}
                      </Typography>
                      <Typography variant="caption" color="text.secondary">
                        {cmd.description}
                      </Typography>
                    </MenuItem>
                  ))}
                </MenuList>
              </MuiPaper>
            </ClickAwayListener>
          </Popper>
          </Box>
          <IconButton type="submit" color="primary" aria-label="send">
            <SendIcon />
          </IconButton>
        </Box>
      </Box>
    </Paper>
  );
}



import React, { useMemo, useState } from "react";
import { useSelector, useDispatch } from "react-redux";
import {
  Box,
  Typography,
  Paper,
  Chip,
  IconButton,
  Divider,
  Accordion,
  AccordionSummary,
  AccordionDetails,
  TextField,
  Autocomplete,
} from "@mui/material";
import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import EditIcon from "@mui/icons-material/Edit";
import SaveIcon from "@mui/icons-material/Save";
import CancelIcon from "@mui/icons-material/Cancel";
import { usePartySocket } from "partysocket/react";
import { RootState } from "../store";
import { useSelection } from "../contexts/SelectionContext";
import { projectsSlice } from "../store/slices/projectsSlice";
import type { Project, Feature, Message } from "../../shared";

interface ProjectDetailsProps {
  project: Project;
  onBack: () => void;
  room: string;
}

export function ProjectDetails({ project, onBack, room }: ProjectDetailsProps) {
  const tenants = useSelector((state: RootState) => state.tenants.entities);
  const features = useSelector((state: RootState) => state.features.entities);
  const projectTaskTypes = useSelector((state: RootState) => state.projectTaskTypes.entities);
  const taskTypes = useSelector((state: RootState) => state.taskTypes.entities);
  const dispatch = useDispatch();
  const { setSelectedProject, setSelectedFeature, selectedFeature } = useSelection();
  // Track which epics should stay expanded (separate from selection)
  const [expandedEpics, setExpandedEpics] = React.useState<Set<number>>(new Set());
  // Track which stories should stay expanded (separate from selection)
  const [expandedStories, setExpandedStories] = React.useState<Set<number>>(new Set());
  
  // Edit state
  const [isEditingName, setIsEditingName] = useState(false);
  const [isEditingDescription, setIsEditingDescription] = useState(false);
  const [editedName, setEditedName] = useState(project.name);
  const [editedDescription, setEditedDescription] = useState(project.description || "");
  
  // Get socket from room
  const socket = usePartySocket({
    party: "chat",
    room: room || "default",
  });
  
  // Update local state when project changes
  React.useEffect(() => {
    setEditedName(project.name);
    setEditedDescription(project.description || "");
  }, [project.name, project.description]);
  
  // Handle save name
  const handleSaveName = () => {
    if (editedName.trim() && editedName !== project.name) {
      socket.send(
        JSON.stringify({
          type: "command",
          command: "update_project",
          args: [project.id.toString(), "name", editedName.trim()],
          username: "User",
        } satisfies Message)
      );
    }
    setIsEditingName(false);
  };
  
  // Handle cancel name edit
  const handleCancelName = () => {
    setEditedName(project.name);
    setIsEditingName(false);
  };
  
  // Handle save description
  const handleSaveDescription = () => {
    if (editedDescription !== (project.description || "")) {
      socket.send(
        JSON.stringify({
          type: "command",
          command: "update_project",
          args: [project.id.toString(), "description", editedDescription],
          username: "User",
        } satisfies Message)
      );
    }
    setIsEditingDescription(false);
  };
  
  // Handle cancel description edit
  const handleCancelDescription = () => {
    setEditedDescription(project.description || "");
    setIsEditingDescription(false);
  };

  // Update context when project changes
  React.useEffect(() => {
    setSelectedProject(project);
  }, [project, setSelectedProject]);

  const tenant = tenants[project.tenant_id];

  // Get connected task types for this project
  const connectedTaskTypes = useMemo(() => {
    const connections = Object.values(projectTaskTypes).filter(
      (ptt) => ptt.project_id === project.id && ptt.is_enabled
    );
    return connections
      .map((connection) => {
        const taskType = taskTypes[connection.task_type_id];
        return taskType ? { connection, taskType } : null;
      })
      .filter((item): item is { connection: typeof connections[0]; taskType: typeof taskTypes[0] } => item !== null)
      .sort((a, b) => {
        // Sort by task type order, then by name
        if (a.taskType.order !== b.taskType.order) {
          return a.taskType.order - b.taskType.order;
        }
        return a.taskType.name.localeCompare(b.taskType.name);
      });
  }, [projectTaskTypes, taskTypes, project.id]);

  // Get features for this project, organized by hierarchy
  const projectFeatures = useMemo(() => {
    const allFeatures = Object.values(features).filter(
      (f) => f.project_id === project.id
    );
    
    // Separate by type and deduplicate by ID
    const seenEpicIds = new Set<number>();
    const epics = allFeatures.filter((f) => {
      if (f.feature_type === "epic") {
        if (seenEpicIds.has(f.id)) {
          console.warn(`[ProjectDetails] Duplicate epic found: id=${f.id}, title="${f.title}"`);
          return false;
        }
        seenEpicIds.add(f.id);
        return true;
      }
      return false;
    });
    const stories = allFeatures.filter((f) => f.feature_type === "story");
    const tasks = allFeatures.filter((f) => f.feature_type === "task");

    // Organize stories under epics
    const storiesByEpic = new Map<number, Feature[]>();
    const orphanedStories: Feature[] = []; // Stories without a parent
    stories.forEach((story) => {
      if (story.parent_id) {
        if (!storiesByEpic.has(story.parent_id)) {
          storiesByEpic.set(story.parent_id, []);
        }
        storiesByEpic.get(story.parent_id)!.push(story);
      } else {
        // Story without a parent - show it as orphaned
        orphanedStories.push(story);
      }
    });

    // Organize tasks under stories
    const tasksByStory = new Map<number, Feature[]>();
    const orphanedTasks: Feature[] = []; // Tasks without a parent story
    tasks.forEach((task) => {
      if (task.parent_id) {
        if (!tasksByStory.has(task.parent_id)) {
          tasksByStory.set(task.parent_id, []);
        }
        tasksByStory.get(task.parent_id)!.push(task);
      } else {
        // Task without a parent - show it as orphaned
        orphanedTasks.push(task);
      }
    });

    return { epics, storiesByEpic, tasksByStory, orphanedStories, orphanedTasks };
  }, [features, project.id]);

  // Keep epics expanded if they contain the selected story
  React.useEffect(() => {
    if (selectedFeature) {
      // Find which epic contains the selected feature
      const epicContainingFeature = projectFeatures.epics.find((epic) => {
        if (selectedFeature.id === epic.id) return true;
        const stories = projectFeatures.storiesByEpic.get(epic.id) || [];
        return stories.some((story) => {
          if (story.id === selectedFeature.id) return true;
          const tasks = projectFeatures.tasksByStory.get(story.id) || [];
          return tasks.some((task) => task.id === selectedFeature.id);
        });
      });
      if (epicContainingFeature) {
        setExpandedEpics((prev) => new Set(prev).add(epicContainingFeature.id));
      }
    }
  }, [selectedFeature, projectFeatures.epics, projectFeatures.storiesByEpic, projectFeatures.tasksByStory]);

  // Keep stories expanded if they contain the selected task
  React.useEffect(() => {
    if (selectedFeature) {
      // Find which story contains the selected task
      projectFeatures.epics.forEach((epic) => {
        const stories = projectFeatures.storiesByEpic.get(epic.id) || [];
        stories.forEach((story) => {
          const tasks = projectFeatures.tasksByStory.get(story.id) || [];
          if (tasks.some((task) => task.id === selectedFeature.id)) {
            setExpandedStories((prev) => new Set(prev).add(story.id));
          }
        });
      });
    }
  }, [selectedFeature, projectFeatures.epics, projectFeatures.storiesByEpic, projectFeatures.tasksByStory]);

  const handleEpicAccordionChange = (epic: Feature, isExpanded: boolean, epicStories: Feature[]) => {
    if (isExpanded) {
      // When expanded, select the epic and mark it as expanded
      setSelectedFeature(epic);
      // Close other epics (unless they contain a selected child)
      // Use current selectedFeature to check which epics to keep open
      const currentSelected = selectedFeature;
      setExpandedEpics((prev) => {
        const next = new Set([epic.id]);
        // Keep other epics open only if they contain a selected child (using current selection, not the new one)
        projectFeatures.epics.forEach((otherEpic) => {
          if (otherEpic.id !== epic.id && prev.has(otherEpic.id)) {
            const otherStories = projectFeatures.storiesByEpic.get(otherEpic.id) || [];
            const hasSelectedChild = currentSelected && (
              otherStories.some(story => story.id === currentSelected.id) ||
              otherStories.some(story => {
                const tasks = projectFeatures.tasksByStory.get(story.id) || [];
                return tasks.some(task => task.id === currentSelected.id);
              })
            );
            if (hasSelectedChild) {
              next.add(otherEpic.id);
            }
          }
        });
        return next;
      });
    } else {
      // When trying to collapse, prevent if:
      // 1. A story within this epic is selected, OR
      // 2. A task within a story of this epic is selected
      const hasSelectedChild = selectedFeature && (
        epicStories.some(story => story.id === selectedFeature.id) ||
        epicStories.some(story => {
          const tasks = projectFeatures.tasksByStory.get(story.id) || [];
          return tasks.some(task => task.id === selectedFeature.id);
        })
      );
      if (hasSelectedChild) {
        // If a child is selected, prevent collapse
        return;
      }
      // Allow collapse if no child is selected
      // Only deselect if this was the selected epic
      if (selectedFeature?.id === epic.id) {
        setSelectedFeature(null);
      }
      // Remove from expanded set
      setExpandedEpics((prev) => {
        const next = new Set(prev);
        next.delete(epic.id);
        return next;
      });
    }
  };

  const handleStoryAccordionChange = (story: Feature, isExpanded: boolean, epicId: number, storyTasks: Feature[], allEpicStories: Feature[]) => {
    if (isExpanded) {
      // When expanded, select the story and ensure parent epic stays open
      setSelectedFeature(story);
      setExpandedEpics((prev) => new Set(prev).add(epicId));
      // Close other stories in the same epic (unless they contain a selected task)
      // Use current selectedFeature to check which stories to keep open
      const currentSelected = selectedFeature;
      setExpandedStories((prev) => {
        const next = new Set([story.id]);
        // Keep other stories in this epic open only if they contain a selected task (using current selection)
        allEpicStories.forEach((otherStory) => {
          if (otherStory.id !== story.id && prev.has(otherStory.id)) {
            const otherTasks = projectFeatures.tasksByStory.get(otherStory.id) || [];
            const hasSelectedTask = currentSelected && otherTasks.some(task => task.id === currentSelected.id);
            if (hasSelectedTask) {
              next.add(otherStory.id);
            }
          }
        });
        // Keep stories from other epics open if they contain a selected task (using current selection)
        projectFeatures.epics.forEach((epic) => {
          if (epic.id !== epicId) {
            const otherEpicStories = projectFeatures.storiesByEpic.get(epic.id) || [];
            otherEpicStories.forEach((otherStory) => {
              if (prev.has(otherStory.id)) {
                const otherTasks = projectFeatures.tasksByStory.get(otherStory.id) || [];
                const hasSelectedTask = currentSelected && otherTasks.some(task => task.id === currentSelected.id);
                if (hasSelectedTask) {
                  next.add(otherStory.id);
                }
              }
            });
          }
        });
        return next;
      });
    } else {
      // When trying to collapse, prevent if a task within this story is selected
      if (selectedFeature && storyTasks.some(task => task.id === selectedFeature.id)) {
        // If a task within this story is selected, prevent collapse
        return;
      }
      // Allow collapse if no task is selected
      // When collapsed, deselect if this was the selected story
      if (selectedFeature?.id === story.id) {
        setSelectedFeature(null);
      }
      // Remove from expanded set
      setExpandedStories((prev) => {
        const next = new Set(prev);
        next.delete(story.id);
        return next;
      });
      // Don't remove epic from expanded set - keep it open
    }
  };

  const getStatusColor = (status: string) => {
    switch (status.toLowerCase()) {
      case "open":
        return "default";
      case "in_progress":
        return "primary";
      case "done":
      case "closed":
        return "success";
      default:
        return "default";
    }
  };

  const getFeatureTypeColor = (type: string) => {
    switch (type) {
      case "epic":
        return "primary";
      case "story":
        return "secondary";
      case "task":
        return "info";
      default:
        return "default";
    }
  };

  return (
    <Box sx={{ p: 3, height: "100%", overflow: "auto" }}>
      {/* Header with back button */}
      <Box sx={{ display: "flex", alignItems: "center", gap: 2, mb: 3 }}>
        <IconButton onClick={onBack} color="primary" aria-label="back">
          <ArrowBackIcon />
        </IconButton>
        <Typography variant="h4" component="h1">
          Project Details
        </Typography>
      </Box>

      <Paper elevation={2} sx={{ p: 3, borderRadius: 2 }}>
        {/* Project Name */}
        <Box sx={{ mb: 3 }}>
          <Box sx={{ display: "flex", alignItems: "center", gap: 2, mb: 2 }}>
            {isEditingName ? (
              <Box sx={{ display: "flex", alignItems: "center", gap: 1, flex: 1 }}>
                <TextField
                  value={editedName}
                  onChange={(e) => setEditedName(e.target.value)}
                  variant="outlined"
                  size="small"
                  fullWidth
                  autoFocus
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      handleSaveName();
                    } else if (e.key === "Escape") {
                      handleCancelName();
                    }
                  }}
                />
                <IconButton onClick={handleSaveName} color="primary" size="small">
                  <SaveIcon />
                </IconButton>
                <IconButton onClick={handleCancelName} size="small">
                  <CancelIcon />
                </IconButton>
              </Box>
            ) : (
              <>
                <Typography variant="h5" component="h2" sx={{ flex: 1 }}>
                  {project.name}
                </Typography>
                <IconButton
                  onClick={() => setIsEditingName(true)}
                  size="small"
                  sx={{ ml: 1 }}
                >
                  <EditIcon fontSize="small" />
                </IconButton>
              </>
            )}
            <Chip
              label={tenant ? tenant.name : `Tenant ${project.tenant_id}`}
              color="primary"
              variant="outlined"
            />
            <Chip
              label={project.is_active ? "Active" : "Inactive"}
              color={project.is_active ? "success" : "default"}
              size="small"
            />
          </Box>
        </Box>

        <Divider sx={{ my: 3 }} />

        {/* Project Information - Two Column Layout */}
        <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" }, gap: 2 }}>
          {/* Slug */}
          <Box>
            <Typography variant="caption" color="text.secondary" display="block" gutterBottom>
              Slug
            </Typography>
            <Typography variant="body2">{project.slug}</Typography>
          </Box>

          {/* Description */}
          <Box>
            <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", mb: 0.5 }}>
              <Typography variant="caption" color="text.secondary" display="block">
                Description
              </Typography>
              {!isEditingDescription && (
                <IconButton
                  onClick={() => setIsEditingDescription(true)}
                  size="small"
                  sx={{ ml: 1 }}
                >
                  <EditIcon fontSize="small" />
                </IconButton>
              )}
            </Box>
            {isEditingDescription ? (
              <Box sx={{ display: "flex", flexDirection: "column", gap: 1 }}>
                <TextField
                  value={editedDescription}
                  onChange={(e) => setEditedDescription(e.target.value)}
                  variant="outlined"
                  size="small"
                  multiline
                  rows={3}
                  fullWidth
                  autoFocus
                />
                <Box sx={{ display: "flex", gap: 1, justifyContent: "flex-end" }}>
                  <IconButton onClick={handleSaveDescription} color="primary" size="small">
                    <SaveIcon />
                  </IconButton>
                  <IconButton onClick={handleCancelDescription} size="small">
                    <CancelIcon />
                  </IconButton>
                </Box>
              </Box>
            ) : (
              <Typography variant="body2">
                {project.description || "No description provided"}
              </Typography>
            )}
          </Box>

          {/* Connected Task Types */}
          <Box sx={{ gridColumn: { xs: "1", sm: "1 / -1" } }}>
            <Typography variant="caption" color="text.secondary" display="block" gutterBottom>
              Task Types
            </Typography>
            {connectedTaskTypes.length === 0 ? (
              <Typography variant="body2" color="text.secondary" sx={{ fontStyle: "italic", fontSize: "0.875rem" }}>
                No task types connected. Use /add_task_type to connect one.
              </Typography>
            ) : (
              <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap", mt: 0.5 }}>
                {connectedTaskTypes.map(({ taskType }) => (
                  <Chip
                    key={taskType.id}
                    label={taskType.name}
                    color="primary"
                    variant="outlined"
                    size="small"
                  />
                ))}
              </Box>
            )}
          </Box>

          {/* Created */}
          <Box>
            <Typography variant="caption" color="text.secondary" display="block" gutterBottom>
              Created
            </Typography>
            <Typography variant="body2" sx={{ fontSize: "0.875rem" }}>
              {new Date(project.created_at).toLocaleString()}
            </Typography>
          </Box>

          {/* Last Updated */}
          <Box>
            <Typography variant="caption" color="text.secondary" display="block" gutterBottom>
              Last Updated
            </Typography>
            <Typography variant="body2" sx={{ fontSize: "0.875rem" }}>
              {new Date(project.updated_at).toLocaleString()}
            </Typography>
          </Box>

          {/* Project ID */}
          <Box>
            <Typography variant="caption" color="text.secondary" display="block" gutterBottom>
              Project ID
            </Typography>
            <Typography variant="body2" fontFamily="monospace" sx={{ fontSize: "0.875rem" }}>
              {project.id}
            </Typography>
          </Box>
        </Box>
      </Paper>

      {/* Features Section */}
      <Box sx={{ mt: 4 }}>
        <Typography variant="h5" component="h2" gutterBottom sx={{ mb: 2 }}>
          Features
        </Typography>

        {projectFeatures.epics.length === 0 && projectFeatures.orphanedStories.length === 0 && projectFeatures.orphanedTasks.length === 0 ? (
          <Paper elevation={1} sx={{ p: 3, textAlign: "center" }}>
            <Typography variant="body2" color="text.secondary">
              No features yet. Use /create_feature to create an epic.
            </Typography>
          </Paper>
        ) : (
          <Box sx={{ display: "flex", flexDirection: "column", gap: 2 }}>
            {/* Show orphaned tasks first (tasks without a parent story) */}
            {projectFeatures.orphanedTasks.length > 0 && (
              <Box sx={{ mb: 2 }}>
                <Typography variant="subtitle2" sx={{ mb: 1, color: "error.main" }}>
                  Tasks without Story ({projectFeatures.orphanedTasks.length})
                </Typography>
                {projectFeatures.orphanedTasks.map((task) => (
                  <Box
                    key={task.id}
                    sx={{
                      p: 1.5,
                      mb: 1,
                      borderLeft: "3px solid",
                      borderColor: selectedFeature?.id === task.id ? "error.main" : "error.light",
                      bgcolor: selectedFeature?.id === task.id ? "action.selected" : "background.paper",
                      cursor: "pointer",
                      "&:hover": { bgcolor: "action.hover" },
                    }}
                    onClick={() => setSelectedFeature(task)}
                  >
                    <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                      <Chip
                        label="task"
                        size="small"
                        color="error"
                        onClick={(e) => e.stopPropagation()}
                      />
                      <Typography variant="body2" sx={{ flex: 1 }}>
                        {task.title}
                      </Typography>
                      <Autocomplete
                        size="small"
                        options={connectedTaskTypes.map(ctt => ctt.taskType)}
                        getOptionLabel={(option) => option.name}
                        value={task.task_type_id ? taskTypes[task.task_type_id] || null : null}
                        onChange={(e, newValue) => {
                          e.stopPropagation();
                          if (newValue) {
                            socket.send(
                              JSON.stringify({
                                type: "command",
                                command: "update_feature",
                                args: [task.id.toString(), "task_type_id", newValue.id.toString()],
                                username: "User",
                              } satisfies Message)
                            );
                          } else {
                            // Clear task type
                            socket.send(
                              JSON.stringify({
                                type: "command",
                                command: "update_feature",
                                args: [task.id.toString(), "task_type_id", ""],
                                username: "User",
                              } satisfies Message)
                            );
                          }
                        }}
                        renderInput={(params) => (
                          <TextField
                            {...params}
                            variant="outlined"
                            size="small"
                            sx={{ minWidth: 120, maxWidth: 200 }}
                            onClick={(e) => e.stopPropagation()}
                          />
                        )}
                        renderOption={(props, option) => (
                          <Box component="li" {...props} onClick={(e) => e.stopPropagation()}>
                            {option.name}
                          </Box>
                        )}
                        sx={{ minWidth: 120, maxWidth: 200 }}
                        onClick={(e) => e.stopPropagation()}
                      />
                    </Box>
                  </Box>
                ))}
              </Box>
            )}
            
            {/* Show orphaned stories (stories without a parent epic) */}
            {projectFeatures.orphanedStories.length > 0 && (
              <Box sx={{ mb: 2 }}>
                <Typography variant="subtitle2" sx={{ mb: 1, color: "warning.main" }}>
                  Stories without Epic ({projectFeatures.orphanedStories.length})
                </Typography>
                {projectFeatures.orphanedStories.map((story) => {
                  const storyTasks = projectFeatures.tasksByStory.get(story.id) || [];
                  const isExpanded = expandedStories.has(story.id) || selectedFeature?.id === story.id ||
                    (selectedFeature ? storyTasks.some(task => task.id === selectedFeature.id) : false);
                  
                  // Get unique task types used by tasks in this story
                  const storyTaskTypes = new Set<number>();
                  storyTasks.forEach(task => {
                    if (task.task_type_id) {
                      storyTaskTypes.add(task.task_type_id);
                    }
                  });
                  
                  return (
                    <Accordion
                      key={story.id}
                      expanded={isExpanded}
                      onChange={(e, isExpanded) => {
                        // For orphaned stories, use a simpler handler (no epic parent)
                        if (isExpanded) {
                          setSelectedFeature(story);
                          setExpandedStories((prev) => {
                            const next = new Set([story.id]);
                            // Keep other stories open if they contain a selected task
                            const currentSelected = selectedFeature;
                            projectFeatures.epics.forEach((epic) => {
                              const otherEpicStories = projectFeatures.storiesByEpic.get(epic.id) || [];
                              otherEpicStories.forEach((otherStory) => {
                                if (prev.has(otherStory.id)) {
                                  const otherTasks = projectFeatures.tasksByStory.get(otherStory.id) || [];
                                  const hasSelectedTask = currentSelected && otherTasks.some(task => task.id === currentSelected.id);
                                  if (hasSelectedTask) {
                                    next.add(otherStory.id);
                                  }
                                }
                              });
                            });
                            // Keep other orphaned stories open if they contain a selected task
                            projectFeatures.orphanedStories.forEach((otherStory) => {
                              if (otherStory.id !== story.id && prev.has(otherStory.id)) {
                                const otherTasks = projectFeatures.tasksByStory.get(otherStory.id) || [];
                                const hasSelectedTask = currentSelected && otherTasks.some(task => task.id === currentSelected.id);
                                if (hasSelectedTask) {
                                  next.add(otherStory.id);
                                }
                              }
                            });
                            return next;
                          });
                        } else {
                          // When collapsing, prevent if a task within this story is selected
                          const hasSelectedTask = selectedFeature && storyTasks.some(task => task.id === selectedFeature.id);
                          if (hasSelectedTask) {
                            return;
                          }
                          if (selectedFeature?.id === story.id) {
                            setSelectedFeature(null);
                          }
                          setExpandedStories((prev) => {
                            const next = new Set(prev);
                            next.delete(story.id);
                            return next;
                          });
                        }
                      }}
                      onClick={(e) => {
                        e.stopPropagation();
                        if (!expandedStories.has(story.id)) {
                          setSelectedFeature(story);
                        }
                      }}
                      sx={{ mb: 1 }}
                    >
                      <AccordionSummary expandIcon={<ExpandMoreIcon />}>
                        <Box sx={{ display: "flex", alignItems: "center", gap: 1, width: "100%" }}>
                          <Typography variant="body2" sx={{ flex: 1 }}>
                            {story.title}
                          </Typography>
                          <Chip
                            label="story"
                            size="small"
                            color="secondary"
                            onClick={(e) => e.stopPropagation()}
                          />
                          {storyTasks.length > 0 && (
                            <Chip
                              label={`${storyTasks.length} task${storyTasks.length !== 1 ? "s" : ""}`}
                              size="small"
                              variant="outlined"
                              onClick={(e) => e.stopPropagation()}
                            />
                          )}
                          {/* Task types used in this story */}
                          {storyTaskTypes.size > 0 && (
                            <Box sx={{ display: "flex", gap: 0.5, flexWrap: "wrap" }}>
                              {Array.from(storyTaskTypes).map((taskTypeId: number) => {
                                const taskType = taskTypes[taskTypeId];
                                return taskType ? (
                                  <Chip
                                    key={taskTypeId}
                                    label={taskType.name}
                                    size="small"
                                    variant="outlined"
                                    sx={{ fontSize: "0.7rem", height: "20px" }}
                                    onClick={(e: React.MouseEvent) => e.stopPropagation()}
                                  />
                                ) : null;
                              })}
                            </Box>
                          )}
                        </Box>
                      </AccordionSummary>
                      <AccordionDetails>
                        <Box sx={{ pl: 2 }}>
                          {storyTasks.length === 0 ? (
                            <Typography variant="body2" color="text.secondary">
                              No tasks yet. Use /create_feature to add tasks to this story.
                            </Typography>
                          ) : (
                            storyTasks.map((task) => (
                              <Box
                                key={task.id}
                                sx={{
                                  p: 1,
                                  mb: 1,
                                  borderLeft: "2px solid",
                                  borderColor: selectedFeature?.id === task.id ? "primary.main" : "divider",
                                  cursor: "pointer",
                                  "&:hover": { bgcolor: "action.hover" },
                                }}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSelectedFeature(task);
                                }}
                              >
                                <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                                  <Typography variant="body2" sx={{ flex: 1 }}>{task.title}</Typography>
                                  <Autocomplete
                                    size="small"
                                    options={connectedTaskTypes.map(ctt => ctt.taskType)}
                                    getOptionLabel={(option) => option.name}
                                    value={task.task_type_id ? taskTypes[task.task_type_id] || null : null}
                                    onChange={(e, newValue) => {
                                      e.stopPropagation();
                                      if (newValue) {
                                        socket.send(
                                          JSON.stringify({
                                            type: "command",
                                            command: "update_feature",
                                            args: [task.id.toString(), "task_type_id", newValue.id.toString()],
                                            username: "User",
                                          } satisfies Message)
                                        );
                                      } else {
                                        // Clear task type
                                        socket.send(
                                          JSON.stringify({
                                            type: "command",
                                            command: "update_feature",
                                            args: [task.id.toString(), "task_type_id", ""],
                                            username: "User",
                                          } satisfies Message)
                                        );
                                      }
                                    }}
                                    renderInput={(params) => (
                                      <TextField
                                        {...params}
                                        variant="outlined"
                                        size="small"
                                        sx={{ minWidth: 120, maxWidth: 200 }}
                                        onClick={(e) => e.stopPropagation()}
                                      />
                                    )}
                                    renderOption={(props, option) => (
                                      <Box component="li" {...props} onClick={(e) => e.stopPropagation()}>
                                        {option.name}
                                      </Box>
                                    )}
                                    sx={{ minWidth: 120, maxWidth: 200 }}
                                    onClick={(e) => e.stopPropagation()}
                                  />
                                </Box>
                              </Box>
                            ))
                          )}
                        </Box>
                      </AccordionDetails>
                    </Accordion>
                  );
                })}
              </Box>
            )}
            
            {/* Show epics */}
            {projectFeatures.epics.map((epic) => {
              const epicStories = projectFeatures.storiesByEpic.get(epic.id) || [];
              // Epic is expanded if:
              // 1. It's explicitly in the expandedEpics set, OR
              // 2. It's selected, OR
              // 3. A story within it is selected
              const isExpanded = expandedEpics.has(epic.id) ||
                selectedFeature?.id === epic.id || 
                (selectedFeature ? epicStories.some(story => story.id === selectedFeature.id) : false);

              // Calculate aggregated stats
              const totalStories = epicStories.length;
              const totalTasks = epicStories.reduce((sum, story) => {
                const tasks = projectFeatures.tasksByStory.get(story.id) || [];
                return sum + tasks.length;
              }, 0);

              // Status breakdown for stories
              const statusCounts = epicStories.reduce((acc, story) => {
                acc[story.status] = (acc[story.status] || 0) + 1;
                return acc;
              }, {} as Record<string, number>);

              return (
                <Accordion
                  key={epic.id}
                  expanded={isExpanded}
                  onChange={(_, expanded) => handleEpicAccordionChange(epic, expanded, epicStories)}
                  elevation={2}
                >
                  <AccordionSummary
                    expandIcon={<ExpandMoreIcon />}
                    sx={{
                      "&.Mui-expanded": {
                        bgcolor: "action.selected",
                      },
                    }}
                  >
                    <Box sx={{ width: "100%", display: "flex", alignItems: "center", gap: 2 }}>
                      <Box sx={{ flex: 1 }}>
                        <Box sx={{ display: "flex", alignItems: "center", gap: 1, mb: 1 }}>
                          <Chip
                            label={epic.feature_type.toUpperCase()}
                            size="small"
                            color={getFeatureTypeColor(epic.feature_type)}
                          />
                          <Typography variant="h6" component="div">
                            {epic.title}
                          </Typography>
                        </Box>
                        {epic.description && (
                          <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
                            {epic.description}
                          </Typography>
                        )}
                        <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap", alignItems: "center" }}>
                          <Chip
                            label={epic.status}
                            size="small"
                            color={getStatusColor(epic.status)}
                          />
                          {epic.priority > 0 && (
                            <Chip label={`Priority: ${epic.priority}`} size="small" />
                          )}
                          {/* Aggregated Stats */}
                          <Chip
                            label={`${totalStories} ${totalStories === 1 ? "story" : "stories"}`}
                            size="small"
                            variant="outlined"
                          />
                          {totalTasks > 0 && (
                            <Chip
                              label={`${totalTasks} ${totalTasks === 1 ? "task" : "tasks"}`}
                              size="small"
                              variant="outlined"
                            />
                          )}
                          {Object.keys(statusCounts).length > 0 && (
                            <Box sx={{ display: "flex", gap: 0.5, ml: 1 }}>
                              {Object.entries(statusCounts).map(([status, count]) => (
                                <Chip
                                  key={status}
                                  label={`${count} ${status}`}
                                  size="small"
                                  color={getStatusColor(status)}
                                  sx={{ fontSize: "0.7rem", height: "20px" }}
                                />
                              ))}
                            </Box>
                          )}
                        </Box>
                      </Box>
                    </Box>
                  </AccordionSummary>
                  <AccordionDetails onClick={(e) => e.stopPropagation()}>
                    <Box sx={{ pt: 2 }}>
                      {epicStories.length === 0 ? (
                        <Typography variant="body2" color="text.secondary" sx={{ fontStyle: "italic" }}>
                          No stories yet. Use /create_story to add a story to this epic.
                        </Typography>
                      ) : (
                        <Box sx={{ display: "flex", flexDirection: "column", gap: 1.5 }}>
                          {epicStories.map((story) => {
                            const storyTasks =
                              projectFeatures.tasksByStory.get(story.id) || [];
                            // Story is expanded if:
                            // 1. It's explicitly in the expandedStories set, OR
                            // 2. It's selected, OR
                            // 3. A task within it is selected
                            const isStoryExpanded = expandedStories.has(story.id) ||
                              selectedFeature?.id === story.id ||
                              (selectedFeature ? storyTasks.some(task => task.id === selectedFeature.id) : false);

                            // Calculate aggregated stats for tasks
                            const totalTasks = storyTasks.length;
                            const taskStatusCounts = storyTasks.reduce((acc, task) => {
                              acc[task.status] = (acc[task.status] || 0) + 1;
                              return acc;
                            }, {} as Record<string, number>);
                            
                            // Get unique task types used by tasks in this story
                            const storyTaskTypes = new Set<number>();
                            storyTasks.forEach(task => {
                              if (task.task_type_id) {
                                storyTaskTypes.add(task.task_type_id);
                              }
                            });

                            return (
                              <Accordion
                                key={story.id}
                                expanded={isStoryExpanded}
                                onChange={(e, expanded) => {
                                  e.stopPropagation();
                                  handleStoryAccordionChange(story, expanded, epic.id, storyTasks, epicStories);
                                }}
                                elevation={1}
                                sx={{ bgcolor: "background.paper" }}
                                onClick={(e) => e.stopPropagation()}
                              >
                                <AccordionSummary
                                  expandIcon={<ExpandMoreIcon />}
                                  sx={{
                                    "&.Mui-expanded": {
                                      bgcolor: "action.selected",
                                    },
                                  }}
                                >
                                  <Box sx={{ width: "100%", display: "flex", alignItems: "center", gap: 1 }}>
                                    <Chip
                                      label={story.feature_type.toUpperCase()}
                                      size="small"
                                      color={getFeatureTypeColor(story.feature_type)}
                                    />
                                    <Typography variant="subtitle1" sx={{ flex: 1 }}>
                                      {story.title}
                                    </Typography>
                                    <Chip
                                      label={story.status}
                                      size="small"
                                      color={getStatusColor(story.status)}
                                    />
                                    {/* Aggregated Stats */}
                                    {totalTasks > 0 && (
                                      <Chip
                                        label={`${totalTasks} ${totalTasks === 1 ? "task" : "tasks"}`}
                                        size="small"
                                        variant="outlined"
                                      />
                                    )}
                                    {Object.keys(taskStatusCounts).length > 0 && (
                                      <Box sx={{ display: "flex", gap: 0.5, ml: 1 }}>
                                        {Object.entries(taskStatusCounts).map(([status, count]) => (
                                          <Chip
                                            key={status}
                                            label={`${count} ${status}`}
                                            size="small"
                                            color={getStatusColor(status)}
                                            sx={{ fontSize: "0.7rem", height: "20px" }}
                                          />
                                        ))}
                                      </Box>
                                    )}
                                    {/* Task types used in this story */}
                                    {storyTaskTypes.size > 0 && (
                                      <Box sx={{ display: "flex", gap: 0.5, ml: 1, flexWrap: "wrap" }}>
                                        {Array.from(storyTaskTypes).map((taskTypeId: number) => {
                                          const taskType = taskTypes[taskTypeId];
                                          return taskType ? (
                                            <Chip
                                              key={taskTypeId}
                                              label={taskType.name}
                                              size="small"
                                              variant="outlined"
                                              sx={{ fontSize: "0.7rem", height: "20px" }}
                                              onClick={(e: React.MouseEvent) => e.stopPropagation()}
                                            />
                                          ) : null;
                                        })}
                                      </Box>
                                    )}
                                  </Box>
                                </AccordionSummary>
                                <AccordionDetails onClick={(e) => e.stopPropagation()}>
                                  <Box sx={{ pt: 1 }}>
                                    {story.description && (
                                      <Typography
                                        variant="body2"
                                        color="text.secondary"
                                        sx={{ mb: 2 }}
                                      >
                                        {story.description}
                                      </Typography>
                                    )}

                                    {/* Tasks (nested under story) */}
                                    {storyTasks.length === 0 ? (
                                      <Typography variant="body2" color="text.secondary" sx={{ fontStyle: "italic" }}>
                                        No tasks yet. Use /create_task to add a task to this story.
                                      </Typography>
                                    ) : (
                                      <Box
                                        sx={{ display: "flex", flexDirection: "column", gap: 1 }}
                                        onClick={(e) => e.stopPropagation()}
                                      >
                                        {storyTasks.map((task) => (
                                          <Box
                                            key={task.id}
                                            onClick={(e) => e.stopPropagation()}
                                            sx={{
                                              display: "flex",
                                              alignItems: "center",
                                              gap: 1,
                                              p: 1.5,
                                              borderRadius: 1,
                                              bgcolor: "background.default",
                                              border: 1,
                                              borderColor: "divider",
                                            }}
                                          >
                                            <Chip
                                              label={task.feature_type.toUpperCase()}
                                              size="small"
                                              color={getFeatureTypeColor(task.feature_type)}
                                              onClick={(e) => e.stopPropagation()}
                                            />
                                            <Typography variant="body2" sx={{ flex: 1 }}>
                                              {task.title}
                                            </Typography>
                                            <Autocomplete
                                              size="small"
                                              options={connectedTaskTypes.map(ctt => ctt.taskType)}
                                              getOptionLabel={(option) => option.name}
                                              value={task.task_type_id ? taskTypes[task.task_type_id] || null : null}
                                              onChange={(e, newValue) => {
                                                e.stopPropagation();
                                                if (newValue) {
                                                  socket.send(
                                                    JSON.stringify({
                                                      type: "command",
                                                      command: "update_feature",
                                                      args: [task.id.toString(), "task_type_id", newValue.id.toString()],
                                                      username: "User",
                                                    } satisfies Message)
                                                  );
                                                } else {
                                                  // Clear task type
                                                  socket.send(
                                                    JSON.stringify({
                                                      type: "command",
                                                      command: "update_feature",
                                                      args: [task.id.toString(), "task_type_id", ""],
                                                      username: "User",
                                                    } satisfies Message)
                                                  );
                                                }
                                              }}
                                              renderInput={(params) => (
                                                <TextField
                                                  {...params}
                                                  variant="outlined"
                                                  size="small"
                                                  sx={{ minWidth: 120, maxWidth: 200 }}
                                                  onClick={(e) => e.stopPropagation()}
                                                />
                                              )}
                                              renderOption={(props, option) => (
                                                <Box component="li" {...props} onClick={(e) => e.stopPropagation()}>
                                                  {option.name}
                                                </Box>
                                              )}
                                              sx={{ minWidth: 120, maxWidth: 200 }}
                                              onClick={(e) => e.stopPropagation()}
                                            />
                                            {task.description && (
                                              <Typography
                                                variant="caption"
                                                color="text.secondary"
                                                sx={{ ml: 1 }}
                                              >
                                                {task.description}
                                              </Typography>
                                            )}
                                          </Box>
                                        ))}
                                      </Box>
                                    )}
                                  </Box>
                                </AccordionDetails>
                              </Accordion>
                            );
                          })}
                        </Box>
                      )}
                    </Box>
                  </AccordionDetails>
                </Accordion>
              );
            })}
          </Box>
        )}
      </Box>
    </Box>
  );
}


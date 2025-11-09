import React from "react";
import { useSelector } from "react-redux";
import {
  Box,
  Typography,
  List,
  ListItem,
  ListItemText,
  Paper,
  Chip,
  Divider,
  IconButton,
  ListItemSecondaryAction,
} from "@mui/material";
import EditIcon from "@mui/icons-material/Edit";
import { RootState } from "../store";
import type { Project } from "../../shared";

interface ProjectListProps {
  onEditProject: (projectSlug: string) => void;
}

export function ProjectList({ onEditProject }: ProjectListProps) {
  const projects = useSelector((state: RootState) => state.projects.entities);
  const tenants = useSelector((state: RootState) => state.tenants.entities);

  const projectArray = Object.values(projects).filter(
    (project) => project.is_active
  );

  const getTenantName = (tenantId: number): string => {
    const tenant = tenants[tenantId];
    return tenant ? tenant.name : `Tenant ${tenantId}`;
  };

  if (projectArray.length === 0) {
    return (
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          height: "100%",
          p: 4,
        }}
      >
        <Typography variant="h6" color="text.secondary">
          No projects found
        </Typography>
      </Box>
    );
  }

  return (
    <Box sx={{ p: 3, height: "100%", overflow: "auto" }}>
      <Typography variant="h4" component="h1" gutterBottom sx={{ mb: 3 }}>
        Projects
      </Typography>
      <List>
        {projectArray.map((project, index) => (
          <React.Fragment key={project.id}>
            <ListItem
              component={Paper}
              elevation={2}
              sx={{
                mb: 2,
                p: 2,
                borderRadius: 2,
                "&:hover": {
                  elevation: 4,
                  transition: "elevation 0.2s",
                },
              }}
            >
              <ListItemText
                primary={
                  <Box sx={{ display: "flex", alignItems: "center", gap: 1, mb: 1 }}>
                    <Typography variant="h6" component="div">
                      {project.name}
                    </Typography>
                    <Chip
                      label={getTenantName(project.tenant_id)}
                      size="small"
                      color="primary"
                      variant="outlined"
                    />
                  </Box>
                }
                secondary={
                  <Box>
                    <Typography
                      variant="body2"
                      color="text.secondary"
                      sx={{ mb: 1 }}
                    >
                      {project.description || "No description"}
                    </Typography>
                    <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap" }}>
                      <Typography variant="caption" color="text.secondary">
                        Slug: {project.slug}
                      </Typography>
                      <Typography variant="caption" color="text.secondary">
                        • Created:{" "}
                        {new Date(project.created_at).toLocaleDateString()}
                      </Typography>
                    </Box>
                  </Box>
                }
              />
              <ListItemSecondaryAction>
                <IconButton
                  edge="end"
                  aria-label="edit"
                  onClick={() => onEditProject(project.slug)}
                  color="primary"
                >
                  <EditIcon />
                </IconButton>
              </ListItemSecondaryAction>
            </ListItem>
            {index < projectArray.length - 1 && <Divider />}
          </React.Fragment>
        ))}
      </List>
    </Box>
  );
}


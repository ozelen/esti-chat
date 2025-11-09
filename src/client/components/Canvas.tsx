import React, { useEffect, useMemo } from "react";
import { Box, Typography } from "@mui/material";
import { useParams, useNavigate } from "react-router";
import { ProjectList } from "./ProjectList";
import { ProjectDetails } from "./ProjectDetails";
import { useSelection } from "../contexts/SelectionContext";
import { useSelector } from "react-redux";
import { RootState } from "../store";

export function Canvas() {
  const { projectSlug, featureId, room } = useParams<{
    projectSlug?: string;
    featureId?: string;
    room?: string;
  }>();
  const navigate = useNavigate();
  const { setSelectedProject, setSelectedFeature } = useSelection();
  const projects = useSelector((state: RootState) => state.projects.entities);
  const features = useSelector((state: RootState) => state.features.entities);

  // Find project by slug
  const project = useMemo(() => {
    if (!projectSlug) return null;
    return Object.values(projects).find((p) => p.slug === projectSlug) || null;
  }, [projectSlug, projects]);

  // Sync URL params with context
  useEffect(() => {
    if (project) {
      setSelectedProject(project);
    } else {
      setSelectedProject(null);
    }
  }, [project, setSelectedProject]);

  useEffect(() => {
    if (featureId) {
      const feature = features[parseInt(featureId)];
      setSelectedFeature(feature || null);
    } else {
      setSelectedFeature(null);
    }
  }, [featureId, features, setSelectedFeature]);

  const handleEditProject = (projectSlug: string) => {
    // Navigate to projects/{slug} - use relative path from current route
    // Since we're in nested routes, navigate to the slug when at projects route
    if (projectSlug) {
      navigate(`${projectSlug}`, { relative: "path" });
    }
  };

  const handleBack = () => {
    // Navigate back to projects list
    navigate("..", { relative: "path" });
  };

  return (
    <Box
      sx={{
        height: "100%",
        width: "100%",
        bgcolor: "background.default",
        overflow: "auto",
      }}
    >
      {projectSlug ? (
        project ? (
          <ProjectDetails project={project} onBack={handleBack} />
        ) : (
          <Box
            sx={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              height: "100%",
              p: 4,
            }}
          >
            <Typography variant="h6" color="error">
              Project not found
            </Typography>
          </Box>
        )
      ) : (
        <ProjectList onEditProject={handleEditProject} />
      )}
    </Box>
  );
}



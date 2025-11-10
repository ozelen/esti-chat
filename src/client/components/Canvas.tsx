import React, { useEffect, useMemo, useState } from "react";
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

  // Track the project ID we're viewing (from the initially found project)
  const [viewingProjectId, setViewingProjectId] = useState<number | null>(null);
  const [lastNavigatedSlug, setLastNavigatedSlug] = useState<string | null>(null);
  
  // When we find a project by slug, remember its ID (only on initial load or when slug changes)
  useEffect(() => {
    if (project) {
      // Only update viewingProjectId if it's different or not set
      if (viewingProjectId !== project.id) {
        setViewingProjectId(project.id);
        // Reset last navigated slug when we find a new project
        setLastNavigatedSlug(project.slug);
      }
    } else if (projectSlug && !viewingProjectId) {
      // If we have a slug but no project found, try to find by any means
      // This handles the case where slug changed but we still want to find the project
      const foundProject = Object.values(projects).find((p) => 
        p.slug.toLowerCase() === projectSlug.toLowerCase()
      );
      if (foundProject) {
        setViewingProjectId(foundProject.id);
        setLastNavigatedSlug(foundProject.slug);
      }
    }
  }, [project?.id, projectSlug, projects, viewingProjectId]);

  // Get the project by ID (in case slug changed)
  const projectById = useMemo(() => {
    if (!viewingProjectId) return null;
    return projects[viewingProjectId] || null;
  }, [viewingProjectId, projects]);

  // Update route when slug changes (e.g., after name edit)
  // Only navigate if the slug actually changed and we haven't already navigated to it
  useEffect(() => {
    if (projectById && projectSlug && projectById.slug !== projectSlug) {
      // Only navigate if we haven't already navigated to this slug
      if (lastNavigatedSlug !== projectById.slug) {
        setLastNavigatedSlug(projectById.slug);
        // Slug has changed, navigate to the new slug
        navigate(`../${projectById.slug}`, { relative: "path", replace: true });
      }
    }
  }, [projectById?.slug, projectSlug, navigate, lastNavigatedSlug]);

  // Use projectById if project by slug is not found (slug changed)
  const displayProject = project || projectById;

  // Sync URL params with context
  useEffect(() => {
    if (displayProject) {
      setSelectedProject(displayProject);
    } else {
      setSelectedProject(null);
    }
  }, [displayProject, setSelectedProject]);

  const { selectedFeature } = useSelection();
  
  // Sync selectedFeature from URL when featureId changes
  useEffect(() => {
    if (featureId) {
      const feature = features[parseInt(featureId)];
      setSelectedFeature(feature || null);
    }
    // Don't clear selection when featureId is removed from URL - preserve user's selection
  }, [featureId, setSelectedFeature, features]);
  
  // Update selectedFeature object when features update (in case it was modified)
  // But preserve the selection if the feature still exists
  useEffect(() => {
    if (selectedFeature && !featureId) {
      // Only update if we have a selection but no featureId in URL
      // (meaning user selected it manually, not from URL)
      const updatedFeature = features[selectedFeature.id];
      if (updatedFeature) {
        // Feature still exists, update the object reference only if it changed
        if (updatedFeature.id !== selectedFeature.id || 
            updatedFeature.title !== selectedFeature.title ||
            updatedFeature.updated_at !== selectedFeature.updated_at) {
          setSelectedFeature(updatedFeature);
        }
      } else {
        // Feature was deleted, clear selection
        setSelectedFeature(null);
      }
    }
  }, [features, selectedFeature, featureId, setSelectedFeature]);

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
        displayProject ? (
          <ProjectDetails project={displayProject} onBack={handleBack} room={room || ""} />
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



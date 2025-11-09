import React from "react";
import { Box } from "@mui/material";
import { Routes, Route, Navigate } from "react-router";
import { ChatPanel } from "./ChatPanel";
import { Canvas } from "./Canvas";

interface LayoutProps {
  room: string;
}

export function Layout({ room }: LayoutProps) {
  return (
    <Box
      sx={{
        display: "flex",
        height: "100vh",
        width: "100%",
        maxWidth: "100vw",
        overflow: "hidden",
        position: "fixed",
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
      }}
    >
      {/* Canvas on the left */}
      <Box
        sx={{
          flex: 1,
          minWidth: 0,
          overflow: "auto",
          height: "100%",
        }}
      >
        <Routes>
          <Route index element={<Navigate to="projects" replace />} />
          <Route path="projects" element={<Canvas />} />
          <Route path="projects/:projectSlug" element={<Canvas />} />
          <Route path="projects/:projectSlug/features/:featureId" element={<Canvas />} />
        </Routes>
      </Box>

      {/* Chat panel on the right - sticky */}
      <Box
        sx={{
          width: 400,
          flexShrink: 0,
          borderLeft: 1,
          borderColor: "divider",
          height: "100%",
          overflow: "hidden",
          position: "sticky",
          right: 0,
          top: 0,
          zIndex: 1,
        }}
      >
        <ChatPanel room={room} />
      </Box>
    </Box>
  );
}



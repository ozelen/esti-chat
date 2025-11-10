import React, { useState, useRef, useEffect } from "react";
import { Box } from "@mui/material";
import { Routes, Route, Navigate } from "react-router";
import { ChatPanel } from "./ChatPanel";
import { Canvas } from "./Canvas";

interface LayoutProps {
  room: string;
}

export function Layout({ room }: LayoutProps) {
  const [chatWidth, setChatWidth] = useState(400);
  const [isResizing, setIsResizing] = useState(false);
  const resizeRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (!isResizing) return;
      
      const newWidth = window.innerWidth - e.clientX;
      // Constrain between 300px and 70% of screen width
      const minWidth = 300;
      const maxWidth = window.innerWidth * 0.7;
      setChatWidth(Math.max(minWidth, Math.min(maxWidth, newWidth)));
    };

    const handleMouseUp = () => {
      setIsResizing(false);
    };

    if (isResizing) {
      document.addEventListener("mousemove", handleMouseMove);
      document.addEventListener("mouseup", handleMouseUp);
      document.body.style.cursor = "col-resize";
      document.body.style.userSelect = "none";
    }

    return () => {
      document.removeEventListener("mousemove", handleMouseMove);
      document.removeEventListener("mouseup", handleMouseUp);
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
    };
  }, [isResizing]);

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

      {/* Resize handle */}
      <Box
        ref={resizeRef}
        onMouseDown={(e) => {
          e.preventDefault();
          setIsResizing(true);
        }}
        sx={{
          width: 4,
          cursor: "col-resize",
          backgroundColor: "divider",
          "&:hover": {
            backgroundColor: "primary.main",
          },
          transition: "background-color 0.2s",
          zIndex: 2,
        }}
      />

      {/* Chat panel on the right - resizable */}
      <Box
        sx={{
          width: chatWidth,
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



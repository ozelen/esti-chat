import React, { createContext, useContext, useState, ReactNode } from "react";
import type { Project, Feature } from "../../shared";

interface SelectionContextType {
  selectedProject: Project | null;
  selectedFeature: Feature | null;
  setSelectedProject: (project: Project | null) => void;
  setSelectedFeature: (feature: Feature | null) => void;
}

const SelectionContext = createContext<SelectionContextType | undefined>(undefined);

export function useSelection() {
  const context = useContext(SelectionContext);
  if (!context) {
    throw new Error("useSelection must be used within SelectionContextProvider");
  }
  return context;
}

interface SelectionContextProviderProps {
  children: ReactNode;
}

export function SelectionContextProvider({ children }: SelectionContextProviderProps) {
  const [selectedProject, setSelectedProject] = useState<Project | null>(null);
  const [selectedFeature, setSelectedFeature] = useState<Feature | null>(null);

  return (
    <SelectionContext.Provider
      value={{
        selectedProject,
        selectedFeature,
        setSelectedProject,
        setSelectedFeature,
      }}
    >
      {children}
    </SelectionContext.Provider>
  );
}


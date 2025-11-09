import { createSlice, PayloadAction } from "@reduxjs/toolkit";
import type { Project, DatabaseState } from "../../../shared";
import { syncAllFromDatabase } from "./syncSlice";

interface ProjectsState {
  entities: Record<number, Project>;
}

const initialState: ProjectsState = {
  entities: {},
};

const projectsSlice = createSlice({
  name: "projects",
  initialState,
  reducers: {
    setProjects: (state, action: PayloadAction<Record<number, Project>>) => {
      state.entities = action.payload;
    },
    syncFromDatabase: (state, action: PayloadAction<DatabaseState>) => {
      state.entities = action.payload.projects;
    },
    addProject: (state, action: PayloadAction<Project>) => {
      state.entities[action.payload.id] = action.payload;
    },
    updateProject: (state, action: PayloadAction<Project>) => {
      if (state.entities[action.payload.id]) {
        state.entities[action.payload.id] = action.payload;
      }
    },
    removeProject: (state, action: PayloadAction<number>) => {
      delete state.entities[action.payload];
    },
  },
  extraReducers: (builder) => {
    builder.addCase(syncAllFromDatabase, (state, action) => {
      state.entities = action.payload.projects;
    });
  },
});

export const {
  setProjects,
  syncFromDatabase,
  addProject,
  updateProject,
  removeProject,
} = projectsSlice.actions;
export default projectsSlice.reducer;


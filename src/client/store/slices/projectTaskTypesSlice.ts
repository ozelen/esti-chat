import { createSlice, PayloadAction } from "@reduxjs/toolkit";
import type { ProjectTaskType, DatabaseState } from "../../../shared";
import { syncAllFromDatabase } from "./syncSlice";

interface ProjectTaskTypesState {
  entities: Record<number, ProjectTaskType>;
}

const initialState: ProjectTaskTypesState = {
  entities: {},
};

const projectTaskTypesSlice = createSlice({
  name: "projectTaskTypes",
  initialState,
  reducers: {
    setProjectTaskTypes: (
      state,
      action: PayloadAction<Record<number, ProjectTaskType>>
    ) => {
      state.entities = action.payload;
    },
    syncFromDatabase: (state, action: PayloadAction<DatabaseState>) => {
      state.entities = action.payload.projectTaskTypes;
    },
    addProjectTaskType: (state, action: PayloadAction<ProjectTaskType>) => {
      state.entities[action.payload.id] = action.payload;
    },
    updateProjectTaskType: (
      state,
      action: PayloadAction<ProjectTaskType>
    ) => {
      if (state.entities[action.payload.id]) {
        state.entities[action.payload.id] = action.payload;
      }
    },
    removeProjectTaskType: (state, action: PayloadAction<number>) => {
      delete state.entities[action.payload];
    },
  },
  extraReducers: (builder) => {
    builder.addCase(syncAllFromDatabase, (state, action) => {
      state.entities = action.payload.projectTaskTypes;
    });
  },
});

export const {
  setProjectTaskTypes,
  syncFromDatabase,
  addProjectTaskType,
  updateProjectTaskType,
  removeProjectTaskType,
} = projectTaskTypesSlice.actions;
export default projectTaskTypesSlice.reducer;


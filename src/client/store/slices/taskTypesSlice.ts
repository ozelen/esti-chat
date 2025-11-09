import { createSlice, PayloadAction } from "@reduxjs/toolkit";
import type { TaskType, DatabaseState } from "../../../shared";
import { syncAllFromDatabase } from "./syncSlice";

interface TaskTypesState {
  entities: Record<number, TaskType>;
}

const initialState: TaskTypesState = {
  entities: {},
};

const taskTypesSlice = createSlice({
  name: "taskTypes",
  initialState,
  reducers: {
    setTaskTypes: (
      state,
      action: PayloadAction<Record<number, TaskType>>
    ) => {
      state.entities = action.payload;
    },
    syncFromDatabase: (state, action: PayloadAction<DatabaseState>) => {
      state.entities = action.payload.taskTypes;
    },
    addTaskType: (state, action: PayloadAction<TaskType>) => {
      state.entities[action.payload.id] = action.payload;
    },
    updateTaskType: (state, action: PayloadAction<TaskType>) => {
      if (state.entities[action.payload.id]) {
        state.entities[action.payload.id] = action.payload;
      }
    },
    removeTaskType: (state, action: PayloadAction<number>) => {
      delete state.entities[action.payload];
    },
  },
  extraReducers: (builder) => {
    builder.addCase(syncAllFromDatabase, (state, action) => {
      state.entities = action.payload.taskTypes;
    });
  },
});

export const {
  setTaskTypes,
  syncFromDatabase,
  addTaskType,
  updateTaskType,
  removeTaskType,
} = taskTypesSlice.actions;
export default taskTypesSlice.reducer;


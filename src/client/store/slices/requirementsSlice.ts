import { createSlice, PayloadAction } from "@reduxjs/toolkit";
import type { Requirement, DatabaseState } from "../../../shared";
import { syncAllFromDatabase } from "./syncSlice";

interface RequirementsState {
  entities: Record<number, Requirement>;
}

const initialState: RequirementsState = {
  entities: {},
};

const requirementsSlice = createSlice({
  name: "requirements",
  initialState,
  reducers: {
    setRequirements: (
      state,
      action: PayloadAction<Record<number, Requirement>>
    ) => {
      state.entities = action.payload;
    },
    syncFromDatabase: (state, action: PayloadAction<DatabaseState>) => {
      state.entities = action.payload.requirements;
    },
    addRequirement: (state, action: PayloadAction<Requirement>) => {
      state.entities[action.payload.id] = action.payload;
    },
    updateRequirement: (state, action: PayloadAction<Requirement>) => {
      if (state.entities[action.payload.id]) {
        state.entities[action.payload.id] = action.payload;
      }
    },
    removeRequirement: (state, action: PayloadAction<number>) => {
      delete state.entities[action.payload];
    },
  },
  extraReducers: (builder) => {
    builder.addCase(syncAllFromDatabase, (state, action) => {
      state.entities = action.payload.requirements;
    });
  },
});

export const {
  setRequirements,
  syncFromDatabase,
  addRequirement,
  updateRequirement,
  removeRequirement,
} = requirementsSlice.actions;
export default requirementsSlice.reducer;


import { createSlice, PayloadAction } from "@reduxjs/toolkit";
import type {
  QualityAttributeScenario,
  DatabaseState,
} from "../../../shared";
import { syncAllFromDatabase } from "./syncSlice";

interface QualityAttributeScenariosState {
  entities: Record<number, QualityAttributeScenario>;
}

const initialState: QualityAttributeScenariosState = {
  entities: {},
};

const qualityAttributeScenariosSlice = createSlice({
  name: "qualityAttributeScenarios",
  initialState,
  reducers: {
    setQualityAttributeScenarios: (
      state,
      action: PayloadAction<Record<number, QualityAttributeScenario>>
    ) => {
      state.entities = action.payload;
    },
    syncFromDatabase: (state, action: PayloadAction<DatabaseState>) => {
      state.entities = action.payload.qualityAttributeScenarios;
    },
    addQualityAttributeScenario: (
      state,
      action: PayloadAction<QualityAttributeScenario>
    ) => {
      state.entities[action.payload.id] = action.payload;
    },
    updateQualityAttributeScenario: (
      state,
      action: PayloadAction<QualityAttributeScenario>
    ) => {
      if (state.entities[action.payload.id]) {
        state.entities[action.payload.id] = action.payload;
      }
    },
    removeQualityAttributeScenario: (state, action: PayloadAction<number>) => {
      delete state.entities[action.payload];
    },
  },
  extraReducers: (builder) => {
    builder.addCase(syncAllFromDatabase, (state, action) => {
      state.entities = action.payload.qualityAttributeScenarios;
    });
  },
});

export const {
  setQualityAttributeScenarios,
  syncFromDatabase,
  addQualityAttributeScenario,
  updateQualityAttributeScenario,
  removeQualityAttributeScenario,
} = qualityAttributeScenariosSlice.actions;
export default qualityAttributeScenariosSlice.reducer;


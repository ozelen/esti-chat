import { createSlice, PayloadAction } from "@reduxjs/toolkit";
import type { Feature, DatabaseState } from "../../../shared";
import { syncAllFromDatabase } from "./syncSlice";

interface FeaturesState {
  entities: Record<number, Feature>;
}

const initialState: FeaturesState = {
  entities: {},
};

const featuresSlice = createSlice({
  name: "features",
  initialState,
  reducers: {
    setFeatures: (
      state,
      action: PayloadAction<Record<number, Feature>>
    ) => {
      state.entities = action.payload;
    },
    syncFromDatabase: (state, action: PayloadAction<DatabaseState>) => {
      state.entities = action.payload.features;
    },
    addFeature: (state, action: PayloadAction<Feature>) => {
      state.entities[action.payload.id] = action.payload;
    },
    updateFeature: (state, action: PayloadAction<Feature>) => {
      if (state.entities[action.payload.id]) {
        state.entities[action.payload.id] = action.payload;
      }
    },
    removeFeature: (state, action: PayloadAction<number>) => {
      delete state.entities[action.payload];
    },
  },
  extraReducers: (builder) => {
    builder.addCase(syncAllFromDatabase, (state, action) => {
      state.entities = action.payload.features;
    });
  },
});

export const {
  setFeatures,
  syncFromDatabase,
  addFeature,
  updateFeature,
  removeFeature,
} = featuresSlice.actions;
export default featuresSlice.reducer;


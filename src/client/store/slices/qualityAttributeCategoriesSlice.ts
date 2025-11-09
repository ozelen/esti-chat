import { createSlice, PayloadAction } from "@reduxjs/toolkit";
import type {
  QualityAttributeCategory,
  DatabaseState,
} from "../../../shared";
import { syncAllFromDatabase } from "./syncSlice";

interface QualityAttributeCategoriesState {
  entities: Record<number, QualityAttributeCategory>;
}

const initialState: QualityAttributeCategoriesState = {
  entities: {},
};

const qualityAttributeCategoriesSlice = createSlice({
  name: "qualityAttributeCategories",
  initialState,
  reducers: {
    setQualityAttributeCategories: (
      state,
      action: PayloadAction<Record<number, QualityAttributeCategory>>
    ) => {
      state.entities = action.payload;
    },
    syncFromDatabase: (state, action: PayloadAction<DatabaseState>) => {
      state.entities = action.payload.qualityAttributeCategories;
    },
    addQualityAttributeCategory: (
      state,
      action: PayloadAction<QualityAttributeCategory>
    ) => {
      state.entities[action.payload.id] = action.payload;
    },
    updateQualityAttributeCategory: (
      state,
      action: PayloadAction<QualityAttributeCategory>
    ) => {
      if (state.entities[action.payload.id]) {
        state.entities[action.payload.id] = action.payload;
      }
    },
    removeQualityAttributeCategory: (state, action: PayloadAction<number>) => {
      delete state.entities[action.payload];
    },
  },
  extraReducers: (builder) => {
    builder.addCase(syncAllFromDatabase, (state, action) => {
      state.entities = action.payload.qualityAttributeCategories;
    });
  },
});

export const {
  setQualityAttributeCategories,
  syncFromDatabase,
  addQualityAttributeCategory,
  updateQualityAttributeCategory,
  removeQualityAttributeCategory,
} = qualityAttributeCategoriesSlice.actions;
export default qualityAttributeCategoriesSlice.reducer;


import { createSlice, PayloadAction } from "@reduxjs/toolkit";
import type { Changelog, DatabaseState } from "../../../shared";
import { syncAllFromDatabase } from "./syncSlice";

interface ChangelogsState {
  entities: Record<string, Changelog>;
}

const initialState: ChangelogsState = {
  entities: {},
};

const changelogsSlice = createSlice({
  name: "changelogs",
  initialState,
  reducers: {
    setChangelogs: (state, action: PayloadAction<Record<string, Changelog>>) => {
      state.entities = action.payload;
    },
    syncFromDatabase: (state, action: PayloadAction<DatabaseState>) => {
      state.entities = action.payload.changelogs;
    },
    addChangelog: (state, action: PayloadAction<Changelog>) => {
      state.entities[action.payload.id] = action.payload;
    },
    updateChangelog: (state, action: PayloadAction<Changelog>) => {
      if (state.entities[action.payload.id]) {
        state.entities[action.payload.id] = action.payload;
      }
    },
    removeChangelog: (state, action: PayloadAction<string>) => {
      delete state.entities[action.payload];
    },
  },
  extraReducers: (builder) => {
    builder.addCase(syncAllFromDatabase, (state, action) => {
      state.entities = action.payload.changelogs;
    });
  },
});

export const {
  setChangelogs,
  syncFromDatabase,
  addChangelog,
  updateChangelog,
  removeChangelog,
} = changelogsSlice.actions;
export default changelogsSlice.reducer;


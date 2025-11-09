import { createAction } from "@reduxjs/toolkit";
import type { DatabaseState } from "../../../shared";

// Action to sync all slices from database state
export const syncAllFromDatabase = createAction<DatabaseState>(
  "sync/allFromDatabase"
);


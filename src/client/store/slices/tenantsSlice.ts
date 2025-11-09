import { createSlice, PayloadAction } from "@reduxjs/toolkit";
import type { Tenant, DatabaseState } from "../../../shared";
import { syncAllFromDatabase } from "./syncSlice";

interface TenantsState {
  entities: Record<number, Tenant>;
}

const initialState: TenantsState = {
  entities: {},
};

const tenantsSlice = createSlice({
  name: "tenants",
  initialState,
  reducers: {
    setTenants: (state, action: PayloadAction<Record<number, Tenant>>) => {
      state.entities = action.payload;
    },
    syncFromDatabase: (state, action: PayloadAction<DatabaseState>) => {
      state.entities = action.payload.tenants;
    },
    addTenant: (state, action: PayloadAction<Tenant>) => {
      state.entities[action.payload.id] = action.payload;
    },
    updateTenant: (state, action: PayloadAction<Tenant>) => {
      if (state.entities[action.payload.id]) {
        state.entities[action.payload.id] = action.payload;
      }
    },
    removeTenant: (state, action: PayloadAction<number>) => {
      delete state.entities[action.payload];
    },
  },
  extraReducers: (builder) => {
    builder.addCase(syncAllFromDatabase, (state, action) => {
      state.entities = action.payload.tenants;
    });
  },
});

export const {
  setTenants,
  syncFromDatabase,
  addTenant,
  updateTenant,
  removeTenant,
} = tenantsSlice.actions;
export default tenantsSlice.reducer;


import { createSlice, PayloadAction } from "@reduxjs/toolkit";
import type { User, DatabaseState } from "../../../shared";
import { syncAllFromDatabase } from "./syncSlice";

interface UsersState {
  entities: Record<number, User>;
}

const initialState: UsersState = {
  entities: {},
};

const usersSlice = createSlice({
  name: "users",
  initialState,
  reducers: {
    setUsers: (state, action: PayloadAction<Record<number, User>>) => {
      state.entities = action.payload;
    },
    syncFromDatabase: (state, action: PayloadAction<DatabaseState>) => {
      state.entities = action.payload.users;
    },
    addUser: (state, action: PayloadAction<User>) => {
      state.entities[action.payload.id] = action.payload;
    },
    updateUser: (state, action: PayloadAction<User>) => {
      if (state.entities[action.payload.id]) {
        state.entities[action.payload.id] = action.payload;
      }
    },
    removeUser: (state, action: PayloadAction<number>) => {
      delete state.entities[action.payload];
    },
  },
  extraReducers: (builder) => {
    builder.addCase(syncAllFromDatabase, (state, action) => {
      state.entities = action.payload.users;
    });
  },
});

export const { setUsers, syncFromDatabase, addUser, updateUser, removeUser } =
  usersSlice.actions;
export default usersSlice.reducer;


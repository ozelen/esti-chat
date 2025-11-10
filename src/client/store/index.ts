import { configureStore } from "@reduxjs/toolkit";
import usersReducer from "./slices/usersSlice";
import tenantsReducer from "./slices/tenantsSlice";
import projectsReducer from "./slices/projectsSlice";
import taskTypesReducer from "./slices/taskTypesSlice";
import projectTaskTypesReducer from "./slices/projectTaskTypesSlice";
import featuresReducer from "./slices/featuresSlice";
import requirementsReducer from "./slices/requirementsSlice";
import qualityAttributeCategoriesReducer from "./slices/qualityAttributeCategoriesSlice";
import qualityAttributeScenariosReducer from "./slices/qualityAttributeScenariosSlice";
import changelogsReducer from "./slices/changelogsSlice";
import { syncAllFromDatabase } from "./slices/syncSlice";

export const store = configureStore({
  reducer: {
    users: usersReducer,
    tenants: tenantsReducer,
    projects: projectsReducer,
    taskTypes: taskTypesReducer,
    projectTaskTypes: projectTaskTypesReducer,
    features: featuresReducer,
    requirements: requirementsReducer,
    qualityAttributeCategories: qualityAttributeCategoriesReducer,
    qualityAttributeScenarios: qualityAttributeScenariosReducer,
    changelogs: changelogsReducer,
  },
  middleware: (getDefaultMiddleware) =>
    getDefaultMiddleware({
      serializableCheck: {
        // Allow Date objects in state
        ignoredActions: [syncAllFromDatabase.type],
        ignoredPaths: [
          "tenants.entities.*.created_at",
          "tenants.entities.*.updated_at",
          "projects.entities.*.created_at",
          "projects.entities.*.updated_at",
          "taskTypes.entities.*.created_at",
          "taskTypes.entities.*.updated_at",
          "projectTaskTypes.entities.*.created_at",
          "projectTaskTypes.entities.*.updated_at",
          "features.entities.*.created_at",
          "features.entities.*.updated_at",
          "requirements.entities.*.created_at",
          "requirements.entities.*.updated_at",
          "qualityAttributeScenarios.entities.*.created_at",
          "qualityAttributeScenarios.entities.*.updated_at",
          "changelogs.entities.*.created_at",
          "changelogs.entities.*.updated_at",
        ],
      },
    }),
});

export type RootState = ReturnType<typeof store.getState>;
export type AppDispatch = typeof store.dispatch;


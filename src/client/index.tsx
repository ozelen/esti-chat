import { createRoot } from "react-dom/client";
import React from "react";
import { Provider } from "react-redux";
import { CssBaseline, GlobalStyles } from "@mui/material";
import {
  BrowserRouter,
  Routes,
  Route,
  Navigate,
  useParams,
} from "react-router";
import { nanoid } from "nanoid";

import { store } from "./store";
import { Layout } from "./components/Layout";
import { ThemeContextProvider } from "./contexts/ThemeContext";
import { SelectionContextProvider } from "./contexts/SelectionContext";

function App() {
  const { room } = useParams<{ room: string }>();

  if (!room) {
    return null;
  }

  return <Layout room={room} />;
}

// eslint-disable-next-line @typescript-eslint/no-non-null-assertion
createRoot(document.getElementById("root")!).render(
  <Provider store={store}>
    <ThemeContextProvider>
      <CssBaseline />
      <GlobalStyles
        styles={{
          "*": {
            boxSizing: "border-box",
          },
          html: {
            margin: 0,
            padding: 0,
            width: "100vw",
            height: "100vh",
            overflow: "hidden",
          },
          body: {
            margin: 0,
            padding: 0,
            width: "100vw",
            height: "100vh",
            overflow: "hidden",
          },
          "#root": {
            margin: 0,
            padding: 0,
            width: "100vw",
            height: "100vh",
            overflow: "hidden",
          },
        }}
      />
      <BrowserRouter>
        <SelectionContextProvider>
          <Routes>
            <Route path="/" element={<Navigate to={`/${nanoid()}`} />} />
            <Route path="/:room/*" element={<App />} />
            <Route path="*" element={<Navigate to="/" />} />
          </Routes>
        </SelectionContextProvider>
      </BrowserRouter>
    </ThemeContextProvider>
  </Provider>,
);

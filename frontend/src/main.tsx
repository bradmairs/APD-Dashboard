import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router";
import App from "./App";
import { watchErrors } from "./errorReports";
import { watchSession } from "./sessionWatch";
import "@fontsource-variable/inter";
import "./index.css";

watchSession();
watchErrors();

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </React.StrictMode>
);

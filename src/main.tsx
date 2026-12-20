import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import "./styles.css";
import { wake } from "./api";

void wake(); // knock on the server the moment the app opens, so it is awake by the time it is needed

createRoot(document.getElementById("root")!).render(<StrictMode><App /></StrictMode>);

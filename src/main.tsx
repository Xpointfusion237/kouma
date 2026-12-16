import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import InstallAppButton from "./components/InstallAppButton";
import "./styles.css";

if (import.meta.env.PROD && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    void navigator.serviceWorker.register("/sw.js").catch(() => undefined);
  });
}

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
    <InstallAppButton />
  </React.StrictMode>
);

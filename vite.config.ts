import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Configuration du serveur de développement et de la compilation KOUMA.
export default defineConfig({
  plugins: [react()],
  server: {
    host: "0.0.0.0"
  },
  build: {
    sourcemap: false
  }
});

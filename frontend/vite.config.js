import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    // Forward API calls to the Express backend, so the browser only ever talks to
    // the Vite dev server (same origin) and the backend needs no CORS setup.
    proxy: {
      "/api": "http://localhost:4000",
    },
  },
});

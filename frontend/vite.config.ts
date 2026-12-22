import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

// Importing defineConfig from "vitest/config" keeps both Vite dev-server
// options and Vitest settings strongly typed in a single config file.
export default defineConfig({
  plugins: [react()],
  server: {
    // Bind strictly to loopback to match our local-first security boundary.
    host: "127.0.0.1",
    port: 5173,
    proxy: {
      // Forward /api requests to FastAPI so the browser talks to one origin.
      "/api": {
        target: "http://127.0.0.1:8000",
        changeOrigin: false,
      },
    },
  },
  test: {
    environment: "jsdom",
    setupFiles: "./src/test/setup.ts",
    coverage: {
      provider: "v8",
      include: ["src/**/*.{ts,tsx}"],
      exclude: ["src/main.tsx", "src/test/**", "src/__tests__/**", "src/types/**"],
      thresholds: {
        statements: 80,
        branches: 80,
        functions: 80,
        lines: 80,
      },
    },
  },
});

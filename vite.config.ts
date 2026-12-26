import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { baselineSecurityHeaders } from "./src/http-headers";

const root = fileURLToPath(new URL(".", import.meta.url));

export default defineConfig({
  root: "web",
  publicDir: "public",
  plugins: [react()],
  build: {
    outDir: "../dist/client",
    emptyOutDir: true,
  },
  server: {
    host: "127.0.0.1",
    port: 5173,
    fs: { allow: [root] },
    headers: baselineSecurityHeaders,
    proxy: {
      "/api": "http://127.0.0.1:8788",
    },
  },
});

import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import studio from "./api/studio.mjs";
export default defineConfig({
  plugins: [
    react(),
    {
      name: "local-studio",
      configureServer(server) {
        server.middlewares.use("/api/studio", (req, res) => {
          if (
            req.headers.origin &&
            new URL(req.headers.origin).host !== req.headers.host
          ) {
            res.writeHead(403);
            res.end();
            return;
          }
          void studio(req, res);
        });
      },
    },
  ],
  server: {
    host: "127.0.0.1",
    port: 5187,
    strictPort: true,
    allowedHosts: process.env.STUDIO_HOST ? [process.env.STUDIO_HOST] : [],
  },
});

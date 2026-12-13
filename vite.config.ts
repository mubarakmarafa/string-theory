import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import studio from "./api/studio.mjs";
const privateScores = !process.env.VERCEL && process.env.LOCAL_STUDIO === "1";
const scores = join(homedir(), ".config", "string-theory", "scores");

export default defineConfig({
  plugins: [
    react(),
    {
      name: "local-studio",
      apply: "serve",
      enforce: "pre",
      async transform(code, id) {
        if (!privateScores || !id.endsWith("/src/music-peaks.json")) return;
        const waves = await readFile(join(scores, "waves.json"), "utf8").catch(
          () => null,
        );
        if (!waves) return;
        const data = JSON.parse(code);
        const [a, b] = JSON.parse(waves);
        if (
          !Array.isArray(a) ||
          !Array.isArray(b) ||
          a.length !== data[2].length ||
          b.length !== data[3].length
        )
          return;
        data.splice(2, 2, a, b);
        return JSON.stringify(data);
      },
      configureServer(server) {
        // Two private score auditions stay outside the public media catalog.
        // Production and a fresh checkout use the original instrumentals.
        if (privateScores) {
          server.middlewares.use(async (req, res, next) => {
            const file = /^\/(music-[23]\.mp3)(?:\?|$)/.exec(
              req.url ?? "",
            )?.[1];
            if (!file || !["GET", "HEAD"].includes(req.method ?? ""))
              return next();
            const data = await readFile(join(scores, file)).catch(() => null);
            if (!data) return next();
            res.writeHead(200, {
              "Content-Type": "audio/mpeg",
              "Content-Length": data.length,
              "Cache-Control": "private, no-store",
            });
            res.end(req.method === "HEAD" ? undefined : data);
          });
        }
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

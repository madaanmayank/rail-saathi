import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import path from "node:path";
import fs from "node:fs";
// @ts-expect-error plain JS module
import { attachRelay } from "./server/relay.mjs";

// Runs api/*.js (Vercel-style handlers) inside the Vite dev server, so local dev matches Vercel.
function localApi(): Plugin {
  return {
    name: "local-api",
    configureServer(server) {
      const envFile = path.resolve(".env.local");
      if (fs.existsSync(envFile)) {
        for (const line of fs.readFileSync(envFile, "utf8").split("\n")) {
          const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
          if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
        }
      }
      if (server.httpServer) attachRelay(server.httpServer);
      // Dev only: record mode (?record=1) posts each spoken line here, and it is saved under public/audio/demo with a manifest.
      server.middlewares.use("/__demo-audio", async (req, res) => {
        if (req.method !== "POST") { res.statusCode = 405; return res.end(); }
        const chunks: Buffer[] = [];
        for await (const c of req) chunks.push(c as Buffer);
        try {
          const { key, audio, ext = "mp3" } = JSON.parse(Buffer.concat(chunks).toString());
          if (!/^[0-9a-f]{16}$/.test(key) || !/^(mp3|wav)$/.test(ext) || typeof audio !== "string") throw new Error("bad clip");
          const dir = path.resolve("public/audio/demo");
          fs.mkdirSync(dir, { recursive: true });
          fs.writeFileSync(path.join(dir, `${key}.${ext}`), Buffer.from(audio, "base64"));
          const mf = path.join(dir, "manifest.json");
          const m = fs.existsSync(mf) ? JSON.parse(fs.readFileSync(mf, "utf8")) : {};
          m[key] = `${key}.${ext}`;
          fs.writeFileSync(mf, JSON.stringify(m, null, 0));
          res.statusCode = 200; res.end("ok");
        } catch (e) { res.statusCode = 400; res.end(String(e)); }
      });
      server.middlewares.use(async (req, res, next) => {
        if (!req.url?.startsWith("/api/")) return next();
        const name = req.url.slice(5).split("?")[0];
        const file = path.resolve("api", `${name}.js`);
        if (!fs.existsSync(file)) return next();
        const chunks: Buffer[] = [];
        for await (const c of req) chunks.push(c as Buffer);
        const raw = Buffer.concat(chunks);
        const anyReq = req as any;
        anyReq.body = raw.length && req.headers["content-type"]?.includes("json") ? JSON.parse(raw.toString()) : raw;
        const anyRes = res as any;
        anyRes.status = (c: number) => ((res.statusCode = c), anyRes);
        anyRes.json = (o: unknown) => { res.setHeader("content-type", "application/json"); res.end(JSON.stringify(o)); };
        const mod = await server.ssrLoadModule(file);
        await mod.default(anyReq, anyRes);
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), localApi()],
  resolve: { alias: { "@": path.resolve("src") } },
});

import { createHash } from "node:crypto";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { service } from "./service.mjs";
import { check } from "./rules.mjs";

export function app(store, dispatch, env=process.env, initialState) {
  const assets = new Map();
  const execute = service(store, dispatch, initialState);
  const origin = env.ORIGIN || env.RENDER_EXTERNAL_URL || "http://127.0.0.1:8080";
  const origins = new Set([origin]);
  if (env.REMOTE_ORIGIN) {
    const url = new URL(env.REMOTE_ORIGIN);
    check(url.protocol === "https:" && url.origin === env.REMOTE_ORIGIN, "Confira REMOTE_ORIGIN");
    origins.add(url.origin);
  }
  return createServer(async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options","nosniff");
    res.setHeader("Referrer-Policy","no-referrer");
    res.setHeader("X-Frame-Options","SAMEORIGIN");
    try {
      if (req.url === "/healthz" && ["GET","HEAD"].includes(req.method)) {
        res.writeHead(200,{"Content-Type":"text/plain"});
        return res.end("ok");
      }
      if (req.url === "/api") {
        check(origins.has(req.headers.origin));
        res.setHeader("Access-Control-Allow-Origin", req.headers.origin);
        res.setHeader(
          "Access-Control-Allow-Headers",
          "X-DAF-Session,Authorization,Content-Type",
        );
        res.setHeader("Access-Control-Allow-Methods", "POST");
        if (req.method === "OPTIONS") return res.end();
        check(
          req.method === "POST" &&
            Number(req.headers["content-length"]) < 44000000,
          "Requisição inválida ou acima de 44 MB",
        );
        const chunks = [];
        for await (const chunk of req) chunks.push(chunk);
        const data = JSON.parse(Buffer.concat(chunks));

        res.setHeader("Content-Type", "application/json");
        return res.end(
          JSON.stringify(
            await execute(data, (req.headers["x-daf-session"] || req.headers.authorization)?.slice(7)),
          ),
        );
      }
      const file = req.url === "/" ? "index.html" : req.url.slice(1);
      check(/^[a-z]+\.(js|css|html)$/.test(file));
      let asset = assets.get(file);
      if (!asset) {
        const bytes = await readFile(new URL("../public/" + file, import.meta.url));
        asset = {bytes, etag:'"' + createHash("sha256").update(bytes).digest("hex") + '"'};
        assets.set(file, asset);
      }
      // Apenas arquivos públicos do servidor. Respostas da API seguem no-store.
      res.setHeader("Cache-Control", "public, no-cache");
      res.setHeader("ETag", asset.etag);
      if (req.headers["if-none-match"] === asset.etag) {
        res.writeHead(304);
        return res.end();
      }
      res.setHeader(
        "Content-Type",
        { js: "text/javascript", css: "text/css", html: "text/html" }[
          file.split(".")[1]
        ] + "; charset=utf-8",
      );
      res.end(asset.bytes);
    } catch (e) {
      console.error(new Date().toISOString(), e.safe ? e.message : e.name);
      res.writeHead(400, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          error: e.safe
            ? e.message
            : "Falha de comunicação ou dados inválidos. Consulte o controle antes de repetir.",
        }),
      );
    }
  });
}

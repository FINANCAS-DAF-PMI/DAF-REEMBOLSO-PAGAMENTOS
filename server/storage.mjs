import {
  randomBytes,
  createCipheriv,
  createDecipheriv,
  createHmac,
} from "node:crypto";
import { check } from "./rules.mjs";
const env = process.env;
export function seal(data, key) {
  const iv = randomBytes(12),
    cipher = createCipheriv("aes-256-gcm", key, iv);
  const body = Buffer.concat([
    cipher.update(JSON.stringify(data)),
    cipher.final(),
  ]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]);
}
export function open(buf, key) {
  const d = createDecipheriv("aes-256-gcm", key, buf.subarray(0, 12));
  d.setAuthTag(buf.subarray(12, 28));
  return JSON.parse(Buffer.concat([d.update(buf.subarray(28)), d.final()]));
}
export function github() {
  const file = env.DATA_FILE || "daf.bin";
  check(/^[a-z0-9_-]+\.bin$/i.test(file), "Nome da base inválido");
  const token = env.GITHUB_TOKEN || env.GH_TOKEN;
  const key = Buffer.from(env.DATA_KEY || "", "hex");
  check(
    key.length === 32 && env.DATA_REPO && token,
    "Configure o repositório privado e as chaves",
  );
  let cached;
  async function request(path = "", body, raw = false) {
    const r = await fetch(
      "https://api.github.com/repos/" + env.DATA_REPO + path,
      {
        method: body ? "PUT" : "GET",
        headers: {
          Authorization: "Bearer " + token,
          Accept: raw
            ? "application/vnd.github.raw+json"
            : "application/vnd.github+json",
          "Content-Type": "application/json",
        },
        body: body && JSON.stringify(body),
        signal: AbortSignal.timeout(60000),
      },
    );
    check(
      r.ok,
      "GitHub " + r.status + " • confira acesso ou atualize antes de repetir",
    );
    return raw ? Buffer.from(await r.arrayBuffer()) : r.json();
  }
  async function guard() {
    check((await request()).private === true, "Exigido repositório privado");
  }
  return {
    async read({forUpdate = false} = {}) {
      // Só para uma operação que exige gravação condicional antes de responder.
      // O GitHub rejeita o SHA antigo se outro processo mudou a base.
      if (forUpdate && cached) return {state:open(cached.bytes,key), sha:cached.sha};
      await guard();
      const path = "/contents/"+file,
        meta = await request(path);
      if (meta.sha && meta.sha===cached?.sha) return { state:open(cached.bytes,key), sha:meta.sha };
      const bytes = meta.content
        ? Buffer.from(meta.content, "base64")
        : await request("/git/blobs/" + meta.sha, null, true);
      const state=open(bytes,key);
      cached={sha:meta.sha,bytes};
      return {state,sha:meta.sha};
    },
    async write(state, sha) {
      await guard();
      const buf = seal(state, key);
      check(
        buf.length < 70000000,
        "Limite do repositório piloto. Migre os dados antes de continuar.",
      );
      let saved;
      try {
        saved = await request("/contents/"+file, {
          message: "Atualização DAF " + state.revision,
          sha,
          content: buf.toString("base64"),
        });
      } catch (error) {
        cached = null;
        throw error;
      }
      check(saved.content?.sha, "Gravação sem confirmação do GitHub");
      cached={sha:saved.content.sha,bytes:buf};
      return saved.content.sha;
    },
  };
}
export async function google(action, data) {
  check(
    env.GAS_SECRET?.length >= 32 &&
      env.GAS_URL?.startsWith("https://script.google.com/macros/s/"),
    "Google Apps Script não configurado",
  );
  const payload = JSON.stringify({
    action,
    data,
    time: Date.now(),
    nonce: randomBytes(16).toString("hex"),
  });
  const sig = createHmac("sha256", env.GAS_SECRET)
    .update(payload)
    .digest("base64");
  const r = await fetch(env.GAS_URL, {
    method: "POST",
    body: JSON.stringify({ payload, sig }),
    signal: AbortSignal.timeout(100000),
  });
  check(r.ok, "Google indisponível");
  const result = await r.json();
  check(result.ok, result.error || "Confirmação pendente");
  return result.data;
}

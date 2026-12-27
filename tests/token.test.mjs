import test from "node:test";
import assert from "node:assert/strict";
import { github } from "../server/storage.mjs";

test("Token do ambiente tem prioridade e o nome anterior continua aceito", async (t) => {
  const env = process.env;
  const names = ["GITHUB_TOKEN", "GH_TOKEN", "DATA_KEY", "DATA_REPO"];
  const before = names.map((k) => env[k]);
  t.after(() =>
    names.forEach((k, i) => {
      if (before[i] === undefined) delete env[k];
      else env[k] = before[i];
    }),
  );
  env.DATA_KEY = "ab".repeat(32);
  env.DATA_REPO = "teste/dados";
  env.GITHUB_TOKEN = "novo";
  env.GH_TOKEN = "anterior";
  let expected = "novo",
    content;
  t.mock.method(globalThis, "fetch", async (url, opts) => {
    assert.ok(opts.headers.Authorization === "Bearer " + expected);
    if (opts.method === "PUT") content = JSON.parse(opts.body).content;
    else if (url.endsWith("/contents/daf.bin"))
      return Response.json({ content, sha: "teste" });
    return Response.json({ private: true, content: { sha: "teste" } });
  });
  assert.equal(await github().write({ revision: 1 }), "teste");
  delete env.GITHUB_TOKEN;
  expected = "anterior";
  assert.equal(await github().write({ revision: 2 }), "teste");
  assert.deepEqual((await github().read()).state, { revision: 2 });
  delete env.GH_TOKEN;
  assert.throws(() => github(), /Configure/);
});

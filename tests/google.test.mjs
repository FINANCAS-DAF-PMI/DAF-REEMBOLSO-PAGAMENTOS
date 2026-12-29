import { compose } from "../server/mensagens.mjs";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { createHmac, createHash, randomUUID } from "node:crypto";
import { runInNewContext } from "node:vm";
import assert from "node:assert/strict";
const testEmail = "autor@example.org";
test("Apps Script isolado • reuso de pastas, ZIP, destinatário e reconciliação", () => {
  const secret = randomUUID(),
    messages = [],
    folders = [],
    files = [];
  const iterator = (items) => ({
    hasNext: () => items.length > 0,
    next: () => items.shift(),
  });
  function folder(name) {
    const children = [],
      items = [];
    const node = {
      getId: () => name,
      getName: () => name,
      getSharingAccess: () => 1,
      getFoldersByName: (n) =>
        iterator(children.filter((x) => x.getName() === n)),
      createFolder: (n) => {
        const c = folder(n);
        children.push(c);
        return c;
      },
      getFilesByName: (n) => iterator(items.filter((x) => x.getName() === n)),
      createFile: (blob) => {
        const f = {
          getId: () => files.length,
          getName: () => blob.name,
          getSize: () => blob.getBytes().length,
          setName: (n) => (blob.name = n),
          getParents: () => iterator([node]),
          getSharingAccess: () => 1,
          getUrl: () => "restrito",
          getBlob: () => blob,
        };
        items.push(f);
        files.push(f);
        return f;
      },
    };
    folders.push(name);
    return node;
  }
  const root = folder("Teste"),
    props = new Map([["GAS_SECRET", secret]]),
    cache = new Map();
  const sign = (v, k) => createHmac("sha256", k).update(v).digest();
  let compact = false;
  const ctx = {
    LockService: {
      getScriptLock: () => ({
        waitLock() {},
        hasLock: () => true,
        releaseLock() {},
      }),
    },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (k) => props.get(k),
        setProperty: (k, v) => props.set(k, v),
      }),
    },
    ContentService: {
      MimeType: {},
      createTextOutput: (s) => ({ setMimeType: () => JSON.parse(s) }),
    },
    Utilities: {
      unzip: () =>
        ["teste.pdf", "teste.xml", compact ? "teste - Unificado.pdf" : "arquivos_organizados/NF/01_prova.png"].map(
          (name) => ({
            getName: () => name,
            getBytes: () => Buffer.from("teste"),
            setName: (n) => ({ name: n, getBytes: () => Buffer.from("teste") }),
          }),
        ),
      computeHmacSha256Signature: sign,
      Charset: {},
      DigestAlgorithm: {},
      base64Encode: (b) => b.toString("base64"),
      base64Decode: (v) => Buffer.from(v, "base64"),
      newBlob: (b, t, name) => ({
        name,
        getBytes: () => b,
        setName() {
          return this;
        },
      }),
      computeDigest: (alg, b) => createHash("sha256").update(b).digest(),
    },
    Session: { getEffectiveUser: () => ({ getEmail: () => testEmail }) },
    CacheService: {
      getScriptCache: () => ({
        get: (k) => cache.get(k),
        put: (k, v) => cache.set(k, v),
      }),
    },
    DriveApp: {
      Access: { PRIVATE: 1 },
      getFolderById: () => root,
      getFileById: () => files[0],
    },
    GmailApp: {
      sendEmail: (...args) => messages.push(args),
      search: () => messages,
    },
  };
  runInNewContext(
    readFileSync("google/Code.gs", "utf8").replace(
      /const ACCOUNT = .*?;/,
      "const ACCOUNT = " + JSON.stringify(testEmail) + ";",
    ),
    ctx,
  );
  const call = (action, data, key = secret) => {
    const payload = JSON.stringify({
      action,
      data,
      nonce: randomUUID(),
      time: Date.now(),
    });
    return ctx.doPost({
      postData: {
        contents: JSON.stringify({
          payload,
          sig: sign(payload, key).toString("base64"),
        }),
      },
    });
  };
  const data = {
    name: "teste.zip",
    month: "01_2026 - Reembolso",
    zip: Buffer.from("teste").toString("base64"),
    hash: createHash("sha256").update("teste").digest("base64"),
  };
  assert.equal(call("drive", data, "errado").ok, false);
  const file = call("drive", data).data;
  assert.equal(file.hash, data.hash);
  call("drive", data);
  assert.equal(files.length, 1);
  assert.equal(file.month, "01-2026 Reembolso");
  assert.deepEqual(folders, ["Teste", "01_2026", "01-2026 Prestadores", "01-2026 Reembolso"]);
  const mail = {
    key: "abc",
    ...compose({
      kind:"pagamento", numero:"PAGDAF26001", projeto:"Projeto A", valor:"R$ 30,00",
      data:"2026-01-12", status:"Aprovado", conta:"C1", draft:{header:{requesterName:"Ana"}},

    }, "bpo"),
    type: "bpo",
    approved: true,
    file,
    kind: "pagamento",
    proofs: 1,
    destination: {
      to: ["a@example.org"],
      cc: ["b@example.org"],
      bcc: ["c@example.org"],
    },
  };
  assert.equal(call("dispatch", mail).ok, false);
  props.set("DAF_ALLOWED_EMAILS", "a@example.org,b@example.org,c@example.org");
  assert.equal(call("dispatch", mail).ok, false);
  props.set("DAF_BPO_ENABLED", "true");
  assert.equal(call("dispatch", {...mail, approved:false}).ok, false);
  assert.equal(call("dispatch", {...mail, file:null}).ok, false);
  assert.equal(call("dispatch", { ...mail, proofs: 2 }).ok, false);
  assert.equal(messages.length, 0);
  assert.equal(call("dispatch", mail).ok, true);
  props.set("DAFabc", "pendente");
  assert.equal(call("dispatch", mail).ok, true);
  assert.equal(messages.length, 1);
  assert.equal(messages[0][0], "a@example.org");
  assert.equal(messages[0][1], "CHAMADO APROVADO - Pagamento de prestador - PAGDAF26001 - Projeto A - R$ 30,00");
  assert.equal(messages[0][2], mail.body);
  assert.match(messages[0][3].htmlBody,/cid:pmi/);
  assert.match(messages[0][3].htmlBody,/gerada automaticamente/);
  assert.equal(messages[0][3].inlineImages.pmi.getBytes().toString("base64"),mail.logoPmi);
  assert.deepEqual(
    Array.from(messages[0][3].attachments, (b) => b.name),
    ["teste.zip"],
  );
  assert.equal(messages[0][3].cc, "b@example.org");
  assert.equal(messages[0][3].bcc, "c@example.org");
  assert.equal(messages[0][3].attachments[0].getBytes().toString(), "teste");
  props.set("DAF_BPO_ENABLED", "false");
  const internal = {
    ...mail,
    key: "internal",
    type: "approvers",
    approved: false,
    destination: { ...mail.destination, bcc: [] },
  };
  assert.equal(call("dispatch", { ...internal, type: "requester" }).ok, false);
  assert.equal(call("dispatch", internal).ok, true);
  assert.equal(messages[1][3].attachments.length, 1);
  assert.equal(messages[1][3].attachments[0].getBytes().toString(), "teste");
  props.set("DAF_BPO_ENABLED", "true");
  compact = true;
  for (const kind of ["reembolso","pagamento"]) {
    assert.equal(call("dispatch", {...mail,kind,key:kind}).ok,true);
    assert.equal(messages.at(-1)[3].attachments[0].name,"teste.zip");
  }
  const rename = { ...file, previous: file.name, name: "012 - CANCELADO.zip" };
  assert.equal(call("rename", rename).data.name, rename.name);
  assert.equal(call("rename", rename).data.name, rename.name);
  assert.equal(files.length, 1);
  assert.equal(files[0].getBlob().getBytes().toString(), "teste");
  for (const [mes, label] of [["12_2026", "12-2026"], ["01_2027", "01-2027"]]) {
    const before = folders.length;
    for (const kind of ["Prestadores", "Reembolso", "Prestadores"]) {
      const result = call("drive", { ...data, month: mes + " - " + kind });
      assert.equal(result.data.month, label + " " + kind);
      const parent = root.getFoldersByName(mes).next();
      assert.ok(parent.getFoldersByName(result.data.month).next().getFilesByName(data.name).hasNext());
    }
    assert.deepEqual(folders.slice(before), [mes, label + " Prestadores", label + " Reembolso"]);
  }
  assert.equal(call("drive", {...data, month: "13_2026 - Prestadores"}).ok, false);
  assert.equal(files.length, 5);
});

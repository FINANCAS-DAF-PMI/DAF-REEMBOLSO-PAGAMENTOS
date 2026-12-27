import { crc32 } from "node:zlib";
import nome from "../public/nomes.js";
import { check } from "./rules.mjs";
// O gerador JSZip usa STORE, sem criptografia, volumes, comentários ou ZIP64.
export function validarPacote(c, b) {
  const ok = (v) =>
    check(
      v,
      "ZIP incompleto ou inválido. Confira os documentos e gere o pacote novamente.",
    );
  const u = (i) => b.readUInt16LE(i),
    n = (i) => b.readUInt32LE(i);
  const end = b.length - 22;
  ok(
    end > 0 &&
      n(end) === 0x06054b50 &&
      n(end + 4) === 0 &&
      u(end + 8) === u(end + 10) &&
      !u(end + 20),
  );
  let i = n(end + 16),
    offset = 0;
  const docs = new Map(),
    seen = new Set();
  ok(i + n(end + 12) === end);
  for (let k = 0; k < u(end + 10); k++) {
    ok(
      i + 46 <= end &&
        n(i) === 0x02014b50 &&
        n(i + 42) === offset &&
        n(offset) === 0x04034b50,
    );
    const path = b.toString("utf8", i + 46, i + 46 + u(i + 28)),
      size = n(i + 24);
    ok(
      !seen.has(path) &&
        !path.split("/").includes("..") &&
        !/[\\\x00]/.test(path) &&
        !path.startsWith("/"),
    );
    seen.add(path);
    ok(
      !(u(i + 8) & ~2048) &&
        u(offset + 6) === u(i + 8) &&
        !u(i + 10) &&
        !u(offset + 8) &&
        size === n(i + 20) &&
        size === n(offset + 18) &&
        size === n(offset + 22),
    );
    ok(path === b.toString("utf8", offset + 30, offset + 30 + u(offset + 26)));
    const start = offset + 30 + u(offset + 26) + u(offset + 28);
    const data = b.subarray(start, start + size);
    ok(
      data.length === size &&
        n(i + 16) === n(offset + 14) &&
        crc32(data) === n(i + 16),
    );
    if (path.endsWith("/")) ok(!size);
    else {
      ok(size);
      docs.set(path, data);
    }
    offset = start + size;
    i += 46 + u(i + 28) + u(i + 30) + u(i + 32);
  }
  ok(i === end && offset === n(end + 16));
  const report = docs.get(nome(c, "pdf"));
  const combined = docs.get(nome(c) + " - Unificado.pdf");
  const xml = docs.get(nome(c, "xml"))?.toString("utf8");
  ok(seen.size === 3 && docs.size === 3 && xml?.startsWith("<?xml"));
  for (const pdf of [report, combined])
    ok(pdf && pdf.toString("ascii", 0, 5) === "%PDF-" && pdf.includes("%%EOF"));
  ok(!combined.equals(report));
  const entries = c.kind === "pagamento" ? /<Anexo ordem="/g : /<Attachment>/g;
  ok((xml.match(entries) || []).length === c.draft.attachments.length);
  const raw = new Set();
  for (const a of c.draft.attachments) {
    const content = a.dataUrl.split(",")[1],
      bytes = Buffer.from(content, "base64");
    ok(
      /\.(pdf|xml|jpe?g|png)$/i.test(a.name) &&
        bytes.length > 0 &&
        bytes.length <= 18000000 &&
        !raw.has(content),
    );
    raw.add(content);
  }
  ok(raw.size);
}

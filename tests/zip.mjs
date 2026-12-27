import { crc32 } from "node:zlib";
import nome from "../public/nomes.js";
export function zip(c) {
  const files = [],
    central = [];
  let off = 0;
  const xml = c.kind === "pagamento" ? '<Anexo ordem="1"/>' : '<Attachment></Attachment>';
  for (const [path,content] of [
    [nome(c,"xml"), '<?xml version="1.0"?>'+xml],
    [nome(c,"pdf"), "%PDF-1.7 relatório %%EOF"],
    [nome(c)+" - Unificado.pdf", "%PDF-1.7 relatório e anexo %%EOF"],
  ]) {
    const name = Buffer.from(path), data = Buffer.from(content);
    const local = Buffer.alloc(30),
      entry = Buffer.alloc(46);
    local.writeUInt32LE(0x04034b50);
    local.writeUInt32LE(crc32(data), 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(name.length, 26);
    entry.writeUInt32LE(0x02014b50);
    local.copy(entry, 6, 4);
    entry.writeUInt32LE(off, 42);
    files.push(local, name, data);
    central.push(entry, name);
    off += local.length + name.length + data.length;
  }
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50);
  end.writeUInt16LE(central.length / 2, 8);
  end.writeUInt16LE(central.length / 2, 10);
  end.writeUInt32LE(Buffer.concat(central).length, 12);
  end.writeUInt32LE(off, 16);
  return Buffer.concat([...files, ...central, end]).toString("base64");
}

const ACCOUNT = PropertiesService.getScriptProperties().getProperty("DAF_ACCOUNT");
function authorize() {
  if (Session.getEffectiveUser().getEmail() !== ACCOUNT)
    throw Error("Conta incorreta");
  GmailApp.getAliases();
  DriveApp.getFolderById(PropertiesService.getScriptProperties().getProperty("DAF_FOLDER_ID")).getName();
}
function child(parent, name) {
  const it = parent.getFoldersByName(name);
  const folder = it.hasNext() ? it.next() : parent.createFolder(name);
  if (it.hasNext() || folder.getSharingAccess() !== DriveApp.Access.PRIVATE)
    throw Error("Confira pastas duplicadas e acesso");
  return folder;
}
function pastaMensal(root, month) {
  const parts = /^(0[1-9]|1[0-2])_(\d{4}) - (Prestadores|Reembolso)$/.exec(month);
  if (!parts) throw Error("Mês ou categoria inválidos");
  const base = child(root, parts[1] + "_" + parts[2]);
  const prefix = parts[1] + "-" + parts[2] + " ";
  const prestadores = child(base, prefix + "Prestadores");
  const reembolso = child(base, prefix + "Reembolso");
  return parts[3] === "Prestadores" ? prestadores : reembolso;
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  const json = (x) =>
    ContentService.createTextOutput(JSON.stringify(x)).setMimeType(
      ContentService.MimeType.JSON,
    );
  try {
    const { payload, sig } = JSON.parse(e.postData.contents);
    const props = PropertiesService.getScriptProperties();
    const secret = props.getProperty("GAS_SECRET");
    if (
      !secret ||
      Utilities.base64Encode(
        Utilities.computeHmacSha256Signature(
          payload,
          secret,
          Utilities.Charset.UTF_8,
        ),
      ) !== sig
    )
      throw Error();
    const { action, data: d, time, nonce } = JSON.parse(payload);
    if (
      Math.abs(Date.now() - time) > 120000 ||
      Session.getEffectiveUser().getEmail() !== ACCOUNT
    )
      throw Error();
    lock.waitLock(25000);
    const cache = CacheService.getScriptCache();
    if (cache.get(nonce)) throw Error();
    cache.put(nonce, "1", 300);
    if (action === "drive" || action === "probe") {
      const root = DriveApp.getFolderById(d.folder);
      if (root.getSharingAccess() !== DriveApp.Access.PRIVATE) throw Error();
      const test = root;
      if (action === "probe") {
        test
          .createFile("verificacao-" + nonce + ".txt", "DAF")
          .setTrashed(true);
        return json({
          ok: true,
          data: ACCOUNT + " • " + root.getName() + " • escrita confirmada",
        });
      }
      const folder = pastaMensal(root, d.month);
      const it = folder.getFilesByName(d.name);
      const file = it.hasNext()
        ? it.next()
        : folder.createFile(
            Utilities.newBlob(
              Utilities.base64Decode(d.zip),
              "application/zip",
              d.name,
            ),
          );
      if (
        it.hasNext() ||
        file.getSharingAccess() !== DriveApp.Access.PRIVATE ||
        digest(file) !== d.hash
      )
        throw Error();
      return json({
        ok: true,
        data: {
          id: file.getId(),
          name: file.getName(),
          url: file.getUrl(),
          folder: folder.getId(),
          month: folder.getName(),
          at: new Date(),
          hash: d.hash,
        },
      });
    }
    if (action === "rename") {
      const file = DriveApp.getFileById(d.id);
      if (
        file.getSharingAccess() !== DriveApp.Access.PRIVATE ||
        digest(file) !== d.hash ||
        !d.name.endsWith(" - CANCELADO.zip")
      )
        throw Error();
      if (file.getName() !== d.name) {
        if (file.getName() !== d.previous) throw Error();
        const parents = file.getParents();
        if (
          !parents.hasNext() ||
          parents.next().getFilesByName(d.name).hasNext()
        )
          throw Error();
        file.setName(d.name);
      }
      let individualFolder;
      if (d.individualFolder?.id && d.individualFolder?.exclusive === true) {
        const folder = DriveApp.getFolderById(d.individualFolder.id);
        const files = folder.getFiles();
        if (
          !files.hasNext() ||
          files.next().getId() !== d.id ||
          files.hasNext() ||
          folder.getFolders().hasNext() ||
          /^\d{2}_\d{4}/.test(folder.getName())
        )
          throw Error();
        const name = d.name.slice(0, -4);
        if (folder.getName() !== name) folder.setName(name);
        individualFolder = { ...d.individualFolder, name };
      }
      return json({
        ok: true,
        data: { id: file.getId(), name: file.getName(), individualFolder },
      });
    }
    if (action !== "dispatch") throw Error();
    const { to, cc, bcc } = d.destination;
    const all = [...to, ...cc, ...bcc];
    const allowed = (props.getProperty("DAF_ALLOWED_EMAILS") || "")
      .toLowerCase()
      .split(/[,;\s]+/);
    if (
      !to.length ||
      !all.every(
        (x) =>
          /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(x) &&
          allowed.includes(x.toLowerCase()),
      )
    )
      return json({
        ok: false,
        error: "Endereço fora da lista autorizada no Apps Script.",
      });
    if (d.type === "bpo") {
      if (
        d.approved !== true ||
        !d.file || !d.file.name.endsWith(".zip") ||
        d.link ||
        props.getProperty("DAF_BPO_ENABLED") !== "true"
      )
        return json({
          ok: false,
          error: "BPO bloqueado ou documento indisponível.",
        });
    } else if (d.type === "approvers") {
      if (!d.file || d.link || bcc.length || !d.file.name.endsWith(".zip")) throw Error();
    } else if (d.file || !["requester", "probe"].includes(d.type))
      throw Error();
    if (!/^[a-z0-9-]+$/i.test(d.key)) throw Error();
    const key = "DAF" + d.key.replace(/-/g, "");
    if (props.getProperty(key) === "ok")
      return json({ ok: true, data: "aceito" });
    if (props.getProperty(key)) {
      if (!GmailApp.search('in:sent "' + key + '"', 0, 1).length)
        return json({ ok: false, error: "Confirmação pendente" });
    } else {
      const options = {
        name: "DAF – PMI-MG",
        replyTo: ACCOUNT,
        htmlBody: d.htmlBody.replace(
          "<p style=",
          '<div style="font-size:11px;color:#555">Ref. ' +
            key +
            "</div><p style=",
        ),
      };
      if (d.type === "bpo" && d.logoPmi) {
        options.inlineImages = {
          pmi: Utilities.newBlob(Utilities.base64Decode(d.logoPmi), "image/png", "pmi.png"),
        };
      }
      if (cc.length) options.cc = cc.join(",");
      if (bcc.length) options.bcc = bcc.join(",");
      if (d.file) {
        const file = DriveApp.getFileById(d.file.id);
        if (
          file.getSharingAccess() !== DriveApp.Access.PRIVATE ||
          file.getName() !== d.file.name ||
          file.getSize() > 18000000
        )
          throw Error();
        const blob = file.getBlob();
        if (
          Utilities.base64Encode(
            Utilities.computeDigest(
              Utilities.DigestAlgorithm.SHA_256,
              blob.getBytes(),
            ),
          ) !== d.file.hash
        )
          throw Error();
        if (d.type === "approvers") {
          options.attachments = [blob.setName(d.file.name)];
        } else {
        const parts = Utilities.unzip(blob);
        const base = d.file.name.slice(0, -4);
        const unified = parts.find(b => b.getName() === base + " - Unificado.pdf");
        if (unified) {
          const names = [base + ".pdf", base + ".xml", base + " - Unificado.pdf"];
          if (!d.proofs || parts.length !== 3 ||
              !names.every(n => parts.some(b => b.getName() === n && b.getBytes().length)))
            throw Error();
        } else {
        const pdf =
          (d.kind === "reembolso" ? "consolidado/" : "") + base + ".pdf";
        const originals = parts.filter((b) =>
          /^(arquivos|comprovantes)_organizados\/.+\/[^/]+$/.test(b.getName()),
        );
        const report = parts.find((b) => b.getName() === pdf);
        const xml = parts.find((b) => b.getName() === base + ".xml");
        if (!report || !xml || !d.proofs || originals.length !== d.proofs)
          throw Error();
        if (![report, xml, ...originals].every(b => b.getBytes().length)) throw Error();
        }
        options.attachments = [blob.setName(d.file.name)];
        }
      }
      props.setProperty(key, "pendente");
      GmailApp.sendEmail(
        to.join(","),
        d.subject.replace(/[\r\n]/g, " "),
        d.body.replace(/\n\n([^\n]+)$/, "\n\nRef. " + key + "\n\n$1"),
        options,
      );
    }
    props.setProperty(key, "ok");
    return json({ ok: true, data: "aceito" });
  } catch (err) {
    return json({
      ok: false,
      error: "Falha Google. Confira autorização, cota, pasta e permissões.",
    });
  } finally {
    if (lock.hasLock()) lock.releaseLock();
  }
}
function digest(file) {
  return Utilities.base64Encode(
    Utilities.computeDigest(
      Utilities.DigestAlgorithm.SHA_256,
      file.getBlob().getBytes(),
    ),
  );
}

// Compartilhado pelos dois módulos. O item ainda pode ser cancelado até a gravação do formulário.
let pendingFiles = 0,
  modalOriginals = null;
const tipos = {
  pdf: "application/pdf",
  xml: "application/xml",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
};
const extArquivo = (name) => name.split(".").pop().toLowerCase();
function fileNotice(text) {
  const box = qs("expenseModal").classList.contains("open")
    ? qs("stagedFileInfo")
    : qs("fileStatus");
  box.textContent = text;
}
function modalStart() {
  modalOriginals = structuredClone(attachments);
}
function modalEnd(commit) {
  if (pendingFiles) {
    fileNotice("Aguarde a leitura dos arquivos.");
    return false;
  }
  if (!commit && modalOriginals) {
    attachments = modalOriginals;
    renderAttachments();
  }
  modalOriginals = null;
  return true;
}
function refreshFiles() {
  renderAttachments();
  if (!modalOriginals) {
    renderAll();
    return;
  }
  const list = attachments.filter(
    (a) =>
      a.expenseId === editingExpenseId && (editingExpenseId || a.draftItem),
  );
  stagedExpenseFile = list.find((a) => a.source === "expense") || null;
  qs("expFile").disabled = !!stagedExpenseFile;
  stagedComplementFiles = list.filter((a) => a !== stagedExpenseFile);
  qs("filePreviewList").innerHTML = list
    .map(
      (a) =>
        '<div style="padding:6px;overflow-wrap:anywhere">' +
        esc(a.name) +
        " • " +
        extArquivo(a.name).toUpperCase() +
        " • " +
        Math.ceil(a.size / 1024) +
        " KB " +
        fileButtons(a.id) +
        ' <button class="btn small danger" onclick="removeAttachment(\'' +
        a.id +
        "')\">Remover</button></div>",
    )
    .join("");
}
function fileButtons(id) {
  return (
    '<button class="btn small ghost" onclick="viewProof(\'' +
    id +
    '\')">Visualizar</button> <label class="btn small blue">Substituir<input hidden type="file" accept=".xml,.pdf,.png,.jpg,.jpeg" onchange="receiveFiles(this.files,\'replace\',\'' +
    id +
    "');this.value=''\"></label>"
  );
}
async function viewProof(id) {
  const a = attachments.find((x) => x.id === id);
  if (!a) return;
  const dlg = document.createElement("dialog");
  dlg.style.cssText =
    "width:min(94vw,850px);border:0;border-radius:14px;max-height:90vh;overflow:auto";
  dlg.innerHTML =
    '<button class="btn ghost" onclick="this.parentElement.close()">Fechar</button> ' +
    esc(a.name) +
    "<br>";
  const ext = extArquivo(a.name);
  const blob = new Blob([dataURLToUint8Array(a.dataUrl)], { type: tipos[ext] });
  const url = URL.createObjectURL(blob);
  const target = document.createElement(
    ext === "xml" ? "pre" : ext === "pdf" ? "iframe" : "img",
  );
  target.style.cssText =
    "width:100%;max-height:72vh;object-fit:contain;white-space:pre-wrap;overflow:auto";
  if (ext === "xml") target.textContent = await blob.text();
  else {
    target.src = url;
    if (ext === "pdf") target.style.height = "70vh";
  }
  dlg.append(target);
  document.body.append(dlg);
  dlg.onclose = () => {
    URL.revokeObjectURL(url);
    dlg.remove();
  };
  dlg.showModal();
}
async function receiveFiles(files, mode, id) {
  const batch = Array.from(files || []),
    errors = [];
  if (!batch.length) return;
  if (
    mode === "quick" &&
    (batch.length !== 1 || pendingFiles || modalOriginals)
  )
    return fileNotice("Importe uma nota ou comprovante por vez.");
  const editing =
    modalOriginals && expenses.some((e) => e.id === editingExpenseId);
  if (mode === "extra" || (mode === "more" && !editing))
    return fileNotice(
      "Selecione a despesa e use Editar Despesa para anexar complementos.",
    );
  if (
    mode === "main" &&
    (!modalOriginals || batch.length !== 1 || stagedExpenseFile || pendingFiles)
  )
    return fileNotice(
      "Use um único documento principal. Para trocá-lo, clique em Substituir.",
    );
  pendingFiles++;
  try {
    for (const [i, file] of batch.entries()) {
      fileNotice(
        "Carregando " + (i + 1) + " de " + batch.length + " • " + file.name,
      );
      try {
        const ext = extArquivo(file.name);
        if (!Object.hasOwn(tipos, ext))
          throw Error("Use PDF, XML, PNG ou JPEG.");
        if (!file.size || file.size > 18000000)
          throw Error("Arquivo vazio ou acima de 18 MB.");
        const dataUrl = await fileToDataURL(file);
        const raw = dataUrl.split(",")[1];
        const header = atob(raw.slice(0, 16));
        if (
          (ext === "pdf" && !header.startsWith("%PDF-")) ||
          (ext === "png" && !header.startsWith("\x89PNG")) ||
          (["jpg", "jpeg"].includes(ext) && !header.startsWith("\xff\xd8")) ||
          (ext === "xml" && !/^\s*</.test(await file.slice(0, 1024).text()))
        )
          throw Error("O conteúdo não corresponde à extensão.");
        if (
          attachments.some(
            (a) => a.id !== id && a.dataUrl.split(",")[1] === raw,
          )
        )
          throw Error("Arquivo já anexado.");
        if (
          attachments.reduce(
            (n, a) => n + (a.id === id ? 0 : a.size || 0),
            file.size,
          ) > 30000000
        )
          throw Error("Anexos acima de 30 MB.");
        const att = {
          id: id || uid("att"),
          name: file.name,
          size: file.size,
          type: tipos[ext],
          dataUrl,
          order: attachments.length + 1,
        };
        if (mode === "replace") {
          const index = attachments.findIndex((x) => x.id === id);
          if (index < 0) throw Error("Anexo removido.");
          attachments[index] = { ...attachments[index], ...att };
        } else if (mode === "quick") {
          importOne(file, dataUrl);
        } else {
          const editing = mode === "main" || mode === "more";
          att.expenseId = editing ? editingExpenseId : "";
          if (editing) att.draftItem = true;
          att.source =
            mode === "main" && i === 0
              ? "expense"
              : editing
                ? "complementar"
                : "extra";
          if (
            att.source === "expense" &&
            attachments.some(
              (a) => a.expenseId === editingExpenseId && a.source === "expense",
            )
          )
            att.source = "complementar";
          attachments.push(att);
        }
        refreshFiles();
      } catch (e) {
        errors.push(file.name + " • " + e.message);
      }
    }
  } finally {
    pendingFiles--;
    fileNotice(
      errors.length
        ? errors.join(" | ")
        : "Arquivos anexados • " + attachments.length,
    );
  }
}
function commitAttachments(exp) {
  for (const a of attachments)
    if (a.draftItem) {
      a.expenseId = exp.id;
      delete a.draftItem;
    }
  normalizeAttachmentOrder();
}
function removeAttachment(id) {
  attachments = attachments.filter((a) => a.id !== id);
  normalizeAttachmentOrder();
  refreshFiles();
}
function stageExpenseFile(file) {
  return receiveFiles([file], "main");
}
function getFileNameBase() {
  return nomeDAF(
    ticket || {
      numero: "Rascunho",
      tag: qs("tag")?.value || "Projeto",
      data: qs("requestDate")?.value || todayISO(),
      valor: formatBRL(calculateTotals().aprovado),
    },
  );
}
function finalZipName() {
  return nomeDAF(ticket, "zip");
}
window.filesBusy = () => pendingFiles > 0 || !!modalOriginals;

window.originalAttachments = () => modalOriginals || attachments;

// A leitura de imagem ou PDF pode terminar depois que o usuário já começou a editar.
async function fillImportedFields(file, proof, expenseId) {
  const session = modalOriginals;
  const ids = [
    "expValue",
    "expValueBRL",
    "expApproved",
    "expCurrency",
    "expExchange",
    "expGlosa",
    "expClassification",
    "expDate",
    "expSupplier",
    "expDescription",
  ];
  const before = Object.fromEntries(ids.map((id) => [id, qs(id)?.value]));
  const untouched = (id) =>
    qs(id) &&
    !qs(id).disabled &&
    !qs(id).readOnly &&
    qs(id).value === before[id] &&
    document.activeElement !== qs(id);
  const current = () =>
    session === modalOriginals &&
    editingExpenseId === expenseId &&
    attachments.includes(proof);
  try {
    const parsed = await parseProofFile(file, proof.dataUrl);
    if (!current() || !parsed) return;
    for (const [id, key] of [
      ["expClassification", "classification"],
      ["expDate", "date"],
      ["expDescription", "description"],
      ["expSupplier", "supplier"],
    ]) {
      if (parsed[key] && untouched(id)) qs(id).value = parsed[key];
    }
    if (
      parsed.value &&
      untouched("expValue") &&
      ids.slice(0, 6).every((id) => qs(id)?.value === before[id])
    ) {
      qs("expValue").value = formatBRL(parsed.value);
      recalculateExpenseForm(true);
    }
  } catch {
    if (current())
      fileNotice("Anexo incluído. Confira e complete os dados manualmente.");
  }
}

// Os dois módulos usam a mesma ordem do relatório e da lista na tela.
async function appendAttachments(doc) {
  organizeAttachmentsAutomatically();
  const font = await doc.embedFont(PDFLib.StandardFonts.Helvetica);
  const chars = new Set(font.getCharacterSet());
  const printable = text => Array.from(text.normalize("NFC"), c =>
    chars.has(c.codePointAt(0)) ? c : " ").join("");
  for (const [index, file] of attachments.entries()) {
    try {
      const bytes = dataURLToUint8Array(file.dataUrl);
      const name = file.name;
      if (/\.pdf$/i.test(name)) {
        const source = await PDFLib.PDFDocument.load(bytes);
        const pages = await doc.copyPages(source, source.getPageIndices());
        if (!pages.length) throw Error();
        for (const page of pages) doc.addPage(page);
        continue;
      }
      const addPage = () => {
        const page = doc.addPage([595.28,841.89]);
        page.drawText(printable(String(index+1).padStart(2,"0")+" - "+name).slice(0,90),
          {x:30,y:815,size:10,font});
        return page;
      };
      let page = addPage();
      if (/\.xml$/i.test(name)) {
        const text = new TextDecoder().decode(bytes);
        let y = 790;
        for (const line of text.split(/\r?\n/)) {
          const clean = printable(line);
          for (let i=0; i<clean.length; i+=76) {
            if (y<36) { page=addPage(); y=790; }
            page.drawText(clean.slice(i,i+76), {x:30,y,size:7,font});
            y-=11;
          }
        }
      } else {
        const img = /\.png$/i.test(name) ? await doc.embedPng(bytes) : await doc.embedJpg(bytes);
        const scale = Math.min(535/img.width,760/img.height);
        const width = img.width*scale, height = img.height*scale;
        page.drawImage(img,{x:(595.28-width)/2,y:35+(760-height)/2,width,height});
      }
    } catch {
      throw Error("Não foi possível incluir " + file.name + " no PDF unificado. Confira o arquivo.");
    }
  }
}

async function prepareProofs() {
  if (!(await ensurePdfLib())) throw Error("Não foi possível carregar o gerador de PDF.");
  const proofs = await PDFLib.PDFDocument.create();
  await appendAttachments(proofs);
  return proofs;
}

async function buildFinalZipBlob(proofs) {
  if (!window.JSZip) throw Error("Não foi possível carregar o gerador de ZIP.");
  organizeAttachmentsAutomatically();
  const base = getFileNameBase();
  proofs ??= await prepareProofs();
  const report = moduleName === "pagamento" ? await buildPaymentReport() : await buildCleanReportPdfBlob();
  const combined = await PDFLib.PDFDocument.load(await report.arrayBuffer());
  for (const page of await combined.copyPages(proofs,proofs.getPageIndices())) combined.addPage(page);
  const zip = new JSZip();
  zip.file(base+" - Unificado.pdf", await combined.save());
  zip.file(base+".pdf", await proofs.save());
  zip.file(base+".xml", buildXml());
  return zip.generateAsync({type:"blob"});
}

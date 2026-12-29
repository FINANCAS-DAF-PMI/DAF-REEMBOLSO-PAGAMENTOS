const el = (id) => document.getElementById(id),
  value = (id) => el(id).value;
let processing = false,
  state = {},
  token = sessionStorage.getItem("daf_session");
function getBudgetBase() {
  return structuredClone(state.budget || []);
}
const getUsers = () => structuredClone(state.users);
const getCalls = () => state.calls;

window.addEventListener("unhandledrejection", (e) => alert(e.reason.message));
async function api(action, p = {}) {
  let r;
  try {
    const response = await fetch(window.DAF_API, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-DAF-Session": "Bearer " + (token || ""),
      },
      body: JSON.stringify({ action, revision: state.revision, ...p }),
    });
    r = await response.json();
  } catch {
    throw Error(
      "Sem resposta do backend. Confira a conexão e consulte os chamados antes de repetir.",
    );
  }
  if (r.error) {
    if (currentSession && /^Sessão/.test(r.error)) {
      sessionStorage.removeItem("daf_session");
      alert(r.error);
      location.reload();
    }
    throw Error(r.error);
  }
  if (r.update && r.update.revision >= callsRevision) {
    state.calls = r.update.calls;
    callsRevision = r.update.revision;
    state.revision = r.update.revision;
    refreshNotices();
  }
  if (r.me && r.flowVersion !== 2)
    throw Error(
      "Servidor desatualizado. Abra a versão correspondente do portal.",
    );
  if (r.token) sessionStorage.setItem("daf_session", (token = r.token));
  if (r.me) {
    const { result, ...rest } = r;
    state = rest;
    callsRevision = state.revision;
    const help = el("manualLink");
    if (state.manualUrl) {
      help.href = state.manualUrl;
      help.removeAttribute("aria-disabled");
      help.title = "Abrir o manual da DAF em outra aba";
    } else {
      help.removeAttribute("href");
      help.setAttribute("aria-disabled","true");
      help.title = "A DAF ainda não cadastrou o link do manual.";
    }
    window.canViewBudget = r.canViewBudget === true;
    const u = r.me;
    if (currentSession) {
      Object.assign(currentSession, u);
      applyAccessUI();
    } else
      startSession(
        u,
        u.defaultDiretoria,
        false,
        u.role === "DIRETORIA" ? "diretoria" : "email",
      );
    el("settings").hidden = !r.config;
    refreshNotices();
  }
  return r.result;
}
document.addEventListener("DOMContentLoaded", async () => {
  if (token)
    try {
      await api("read");
      if (state.calls.some((c) => c.owner === state.me.email && !c.sent))
        await openCallsControl();
    } catch (e) {
      message("loginMsg", e.message, "error");
    }
});
async function doLogin() {
  try {
    const user = value("loginMode")==="email" ? value("loginEmail") : "dir:"+value("loginDiretoria");
    const password = value("loginPassword");
    const result = await api("login",{user,password});
    if(result?.mustChangePassword){
      showLoginTab("password");
      el("passwordForm").reset();
      el("passEmail").value=user;
      el("oldPassword").value=password;
      message("passMsg","Senha temporária confirmada. Crie uma senha pessoal com pelo menos 8 caracteres para entrar.");
      el("newPassword").focus();
    }
  } catch (e) {
    message("loginMsg", e.message, "error");
  } finally {
    el("loginPassword").value = "";
  }
}
async function logout() {
  if (saving.size) await flushAll();
  try {
    await api("logout");
  } catch (e) {
    alert(e.message);
  } finally {
    sessionStorage.removeItem("daf_session");
    location.reload();
  }
}
async function changePasswordFromLogin() {
  try {
    if (value("newPassword") !== value("confirmPassword"))
      throw Error("Confirmação diferente");
    await api("password", {
      user: value("passEmail"),
      password: value("oldPassword"),
      next: value("newPassword"),
    });
    el("passwordForm").reset();
    showLoginTab("login");
    message("loginMsg","Senha alterada. Entre com a nova senha.");
    el("loginPassword").focus();
  } catch (e) {
    message("passMsg", e.message, "error");
  }
}
async function saveBudgetBase(rows) {
  await api("budget", { rows });
  renderBudgetTable();
  updateNotices();
}
async function saveUsers(rows, target, secret) {
  await api("users", { rows, target, secret });
  renderUsersTable();
}
function askPassword(target) {
  const box = el("panel");
  box.innerHTML =
    "<h3>Definir senha • " +
    esc(target) +
    '</h3><form method="dialog"><input type="password" autocomplete="new-password" required minlength="8" placeholder="Mínimo de 8 caracteres"><button class="btn primary" value="ok">Salvar</button><button class="btn ghost" formnovalidate value="">Cancelar</button></form>';
  box.returnValue = "";
  box.showModal();
  return new Promise(
    (resolve) =>
      (box.onclose = () => {
        const secret = box.querySelector("input").value;
        box.innerHTML = "";
        box.onclose = null;
        resolve(box.returnValue ? secret : null);
      }),
  );
}
async function resetUserPassword(email) {
  const secret = await askPassword(email);
  if (secret) await saveUsers(getUsers(), email, secret);
}
async function saveUserFromAdmin() {
  const rows = getUsers(),
    role = value("adminRole"),
    defaultDiretoria = value("adminDiretoria");
  const email = normalizeEmail(
    role === "DIRETORIA" ? "dir:" + defaultDiretoria : value("adminEmail"),
  );
  const i = rows.findIndex((x) => x.email === email);
  if (
    (i >= 0 && value("editUserEmail") !== email) ||
    (value("editUserEmail") && value("editUserEmail") !== email)
  )
    return alert("Confira o login e a diretoria.");
  const row = {
    ...rows[i],
    email,
    role,
    defaultDiretoria,
    active: el("adminActive").checked,
    canManageUsers: el("adminCanManage").checked,
    canEditBudget: el("adminCanBudget").checked,
    canPagamento: el("adminCanPagamento").checked,
    canReembolso: el("adminCanReembolso").checked,
  };
  let secret;
  if (i < 0) {
    secret = await askPassword(email);
    if (!secret) return;
    rows.push(row);
  } else rows[i] = row;
  await saveUsers(rows, secret ? email : null, secret);
  resetUserForm();
}

const saving = new Set();
window.addEventListener("beforeunload", (e) => {
  if (saving.size || processing) {
    e.preventDefault();
    e.returnValue = "";
  }
});
function autoSave(label, read, write, delay) {
  let timer,
    running,
    dirty = false,
    version = 0;
  const item = { schedule, flush };
  function schedule() {
    dirty = true;
    version++;
    saving.add(item);
    clearTimeout(timer);
    label.textContent = "Alterações pendentes…";
    timer = setTimeout(() => flush().catch(() => {}), delay);
  }
  async function flush() {
    clearTimeout(timer);
    if (running) {
      await running;
      if (dirty) return flush();
      return;
    }
    if (!dirty) return;
    running = (async () => {
      while (dirty) {
        const v = version;
        label.textContent = "Salvando…";
        await write(read());
        if (version === v) dirty = false;
      }
      saving.delete(item);
      label.textContent = "Salvo automaticamente";
    })();
    try {
      await running;
    } catch (e) {
      label.textContent = "Não salvo • " + e.message;
      throw e;
    } finally {
      running = null;
    }
  }
  return item;
}
async function flushAll() {
  for (const item of [...saving]) await item.flush();
}
async function loadRemote(win, kind) {
  if (saving.has(win.draftSaver))
    return alert("Aguarde o salvamento antes de recuperar.");
  const d = await api("load", { kind });
  if (!d) return alert("Nenhum rascunho");
  win.restore(d);
  if (!win.document.getElementById("requestEmail").readOnly)
    win.document.getElementById("requestEmail").value =
      d.requestEmail || win.document.getElementById("requestEmail").value;
  win.originNumber = d.origin;
  win.document.getElementById("requestDate").value = win.todayISO();
  win.updateAll();
}
async function openModule(kind, previous, retry = false) {
  if (processing) return alert("Aguarde a conclusão do envio.");
  if (
    !["pagamento", "reembolso"].includes(kind) ||
    !(kind === "pagamento" ? state.me.canPagamento : state.me.canReembolso)
  )
    return alert("Acesso negado");
  if (saving.size) await flushAll();
  activeModule = kind;
  el("homeView").classList.add("hidden");
  el("moduleView").classList.remove("hidden");
  updateNotices();
  const f = el("moduleFrame");
  f.onload = () => {
    const w = f.contentWindow,
      input = w.document.getElementById("requestEmail");
    w.deadlineDay = state.deadlineDay ?? 2;
    w.document.getElementById("deadlineHint").textContent =
      (kind==="pagamento"?"Nota fiscal":"Despesa")+" · Envie até o dia "+
      String(w.deadlineDay).padStart(2,"0")+" do mês seguinte.";
    input.readOnly = retry;
    input.value =
      previous?.solicitante ||
      (state.me.role === "DIRETORIA" ? "" : state.me.email);
    if (previous) {
      w.restore(structuredClone(previous.draft), retry);
      if (!retry) {
        w.document.getElementById("requestDate").value = w.todayISO();
        w.updateAll();
      }
      if (retry) {
        w.document
          .querySelectorAll("input,select,textarea,button:not(#send)")
          .forEach((x) => (x.disabled = true));
        w.operation = previous.id;
        w.retry = previous;
      } else w.originNumber = previous.numero;
    }
    if (!retry) {
      let last = JSON.stringify(w.snapshot());
      const read = () => ({
        ...w.snapshot(),
        attachments: w.originalAttachments(),
        requestEmail: input.value,
        origin: w.originNumber,
      });
      const saver = (w.draftSaver = autoSave(
        w.document.getElementById("draftStatus"),
        read,
        async (draft) => {
          const key = JSON.stringify(draft);
          if (key !== last) {
            await api("draft", { kind, draft });
            last = key;
          }
        },
        1400,
      ));
      w.scheduleDraft = () => {
        if (!w.retry && !processing) saver.schedule();
      };
      for (const event of ["input", "change"])
        w.document.addEventListener(event, (e) => {
          if (!e.target.closest(".modal,#sec-base")) w.scheduleDraft();
        });
    }
  };
  f.src = kind + ".html";
  f.scrollIntoView({ block: "nearest" });
}
const base64 = (blob) =>
  new Promise((ok, fail) => {
    const reader = new FileReader();
    reader.onload = () => ok(reader.result.split(",")[1]);
    reader.onerror = fail;
    reader.readAsDataURL(blob);
  });
async function submitFrame(w) {
  let busy;
  const q = (id) => w.document.getElementById(id),
    button = q("send"),
    stage = (t) => {
      q("stage").textContent = t;
      if (busy) busy.querySelector("p").textContent = t;
    };
  if (w.filesBusy())
    return stage("Conclua a inclusão dos anexos e feche a edição do item.");
  const requester = q("requesterName");
  requester.setCustomValidity(requester.value.trim() ? "" : "Informe o nome do solicitante.");
  if (!requester.reportValidity()) return;
  const input = q("requestEmail");
  input.setCustomValidity(
    /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(input.value.trim())
      ? ""
      : "Informe um endereço de e-mail válido.",
  );
  input.oninput = () => input.setCustomValidity("");
  if (
    button.disabled ||
    processing ||
    !q("requestEmail").reportValidity() ||
    !w.ensureFinalRequestReady("enviar solicitação")
  )
    return;
  w.organizeAttachmentsAutomatically();
  if (w.retry) w.restore(structuredClone(w.retry.draft), true);
  const draft = structuredClone(w.snapshot()),
    h = draft.header,
    email = q("requestEmail").value,
    kind = activeModule;
  const confirmed = await showCallDetails({
    kind, draft, solicitante:email, projeto:h.project, tag:h.tag, diretoria:h.dir,
    origin:w.originNumber, data:h.requestDate, conta:q("projectAccount").value,
    valor:w.formatBRL(w.calculateTotals().aprovado),
  }, false, null, true);
  if (!confirmed || processing) return;
  processing = true;
  button.disabled = true;
  try {
    busy = document.createElement("dialog");
    busy.className = "sending";
    busy.setAttribute("aria-labelledby","sendingTitle");
    busy.innerHTML = '<div class="spinner"></div><h2 id="sendingTitle">Enviando solicitação</h2><p role="status">Salvando dados…</p><small>Aguarde a confirmação antes de fechar a página.</small>';
    busy.oncancel = event => event.preventDefault();
    document.body.append(busy);
    busy.showModal();
    w.operation ??= crypto.randomUUID();
    await flushAll();
    stage("Conferindo os comprovantes…");
    const proofs = await w.prepareProofs();
    stage("Registrando…");
    const c =
      w.retry ||
      (await api("create", {
        id: w.operation,
        kind,
        email,
        draft,
        origin: w.originNumber,
      }));
    w.retry = c;
    w.document
      .querySelectorAll("input,select,textarea,button")
      .forEach((x) => (x.disabled = true));
    stage(c.numero + " • Gerando documentos…");
    const { blob, name } = await w.packageTicket(c, proofs);
    const link = q("zipLink");
    link.href = URL.createObjectURL(blob);
    link.download = name;
    link.hidden = false;
    stage(
      c.numero + " • Confirmando armazenamento e processando comunicações…",
    );
    await api("drive", { background: true, id: c.id, name, zip: await base64(blob) });
    const saved = state.calls.find((x) => x.id === c.id);
    const ok = saved?.notified === "Pendente";
    stage(
      c.numero +
        (ok
          ? " • Envio aceito pelo serviço. Entrega não confirmada."
          : " • Confirmação pendente"),
    );
    busy.close();
    completion(saved || c, ok, link);
  } catch (e) {
    stage(e.message + (w.retry ? " Consulte o controle de chamados." : ""));
    if (!w.retry) button.disabled = false;
  } finally {
    busy?.remove();
    processing = false;
  }
}
function refreshNotices() {
  const n = state.calls.filter(c => c.pending?.length && !c.deliveryId).length;
  const aviso = el("pendenciasDAF");
  aviso.hidden = !state.config || !n;
  aviso.textContent = n + " chamado(s) com pendência de envio ou de arquivo. Consulte o Controle de chamados.";
  const info = document.getElementById("deliveryStatus");
  if (info) {
    const c = state.calls.find(x=>x.id === info.dataset.call);
    if (c && !c.deliveryId) {
      info.textContent = c.notified === c.status
        ? "Arquivo salvo no Drive. O serviço de e-mail aceitou a confirmação para o solicitante."
        : "Solicitação registrada. A confirmação está pendente. Consulte o Controle de chamados. Não é necessário realizar uma nova solicitação.";
    }
  }
}
function completion(c, ok, link) {
  const box = document.createElement("dialog");
  box.style.cssText =
    "width:min(94vw,640px);overflow-wrap:anywhere;padding:24px;border:0;border-radius:16px";
  box.innerHTML =
    '<div style="color:#15803d;font-size:42px">✓</div><h2>SOLICITAÇÃO CONCLUÍDA COM SUCESSO!</h2><p id="deliveryStatus" role="status">' +
    (c.deliveryId
      ? "O arquivo foi salvo no Drive. Os avisos estão sendo processados. Você pode acompanhar o envio no Controle de chamados."
      : ok
      ? "Sua solicitação foi registrada e encaminhada para análise.<br>Você receberá um e-mail de confirmação no endereço abaixo."
      : "Sua solicitação foi registrada com sucesso. O envio do e-mail de confirmação está pendente. Não é necessário realizar uma nova solicitação.") +
    "</p><strong>" +
    esc(c.solicitante) +
    "</strong><h3>RESUMO DA SOLICITAÇÃO</h3>" +
    [
      "Número do chamado: " + c.numero,
      "Projeto: " + c.tag,
      "Tipo de solicitação: " +
        (c.kind === "pagamento" ? "Pagamento de prestadores" : "Reembolso"),
      "Data: " + c.data.split("-").reverse().join("/"),
      "Valor total: " + c.valor,
      "Status: " + c.status,
    ]
      .map((t) => "<p>" + esc(t) + "</p>")
      .join("") +
    '<details><summary class="btn ghost">Visualizar chamado</summary><p>' +
    esc(
      c.projeto +
        " • " +
        c.favorecido +
        " • " +
        (c.tech || "Consulte o controle de chamados"),
    ) +
    '</p></details><div class="actions"><button id="backDone" class="btn ghost">Voltar à tela anterior</button><button id="newDone" class="btn primary">Nova solicitação</button></div>';
  document.body.append(box);
  box.querySelector("#deliveryStatus").dataset.call = c.id;
  box.querySelector("details").append(link.cloneNode(true));
  box.onclose = () => {
    const frame = el("moduleFrame");
    frame.onload = null;
    URL.revokeObjectURL(link.href);
    frame.src = "about:blank";
    box.remove();
    showHome();
    if (box.returnValue === "new") openModule(c.kind);
  };
  el("backDone").onclick = () => box.close();
  el("newDone").onclick = () => box.close("new");
  box.showModal();
}
function renderCallsTable() {
  const button = (a, t) =>
    '<button class="btn small ghost" data-action="' +
    a +
    '">' +
    t +
    "</button>";
  const rows = filteredCalls();
  const pending = rows.filter(c => c.status === "Pendente").length;
  el("callsNotice").textContent = rows.length + (rows.length===1?" chamado":" chamados") + " · " + pending + (pending===1?" pendente":" pendentes");
  el("quickPending").textContent = value("callStatus")==="Pendente" ? "Ver todas as situações" : "Ver pendentes";
  el("callsTable").innerHTML =
    "<thead><tr><th>Protocolo</th><th>Projeto</th><th>Conta</th><th>Solicitante</th><th>Valor</th><th>Situação</th><th>Ações</th></tr></thead><tbody>" +
    (rows.length ? "" : '<tr><td colspan="7">Nenhum chamado encontrado. Confira os filtros.</td></tr>') +
    rows.map((c) => {
        let ops = button("detail", "Detalhes");
        if (!c.deliveryId && c.sent && state.approver && c.status === "Pendente")
          ops += button("Aprovado", "Aprovar") + button("Recusado", "Recusar");
        if (!c.deliveryId && state.me.role === "BPO" && c.status === "Aprovado")
          ops += button("Recusado", "Recusar pelo BPO");
        if (
          !c.deliveryId && c.file &&
          ((c.status === "Pendente" &&
            (state.approver || c.owner === state.me.email)) ||
            (c.status === "Aprovado" && state.approver))
        )
          ops += button("Cancelado", "Cancelar");
        if (c.canRedo)
          ops += button("redo", "Refazer solicitação");
        if (c.owner === state.me.email && !c.sent && c.tech !== "Legado")
          ops += button("retry", "Retomar");
        if (
          c.sent && (!c.deliveryId || c.retryDelivery) &&
          (c.pending?.length || c.notified !== c.status) &&
          (state.approver || c.owner === state.me.email)
        )
          ops += button("notify", "Retomar notificação");
        const type = c.kind==="pagamento" ? "Prestador" : "Reembolso";
        const notice = [c.bpoWarning,...(c.deliveryId ? [] : c.pending || [])].filter(Boolean).join(" • ");
        const status = ["Pendente","Aprovado","Recusado","Recusado pelo BPO","Cancelado"].includes(c.status) ? c.status : "Outro";
        const bpo = c.dispatch?.bpo?.ok ? "ZIP enviado ao BPO" : c.bpoEligible ? "BPO pendente" : "BPO não acionado";
        const mail = c.retryDelivery ? "Retome o processamento" : c.deliveryId ? "Processando comunicações…" : c.notified === c.status ? "E-mail aceito pelo serviço" : "Aviso pendente";
        return `<tr data-id="${esc(c.id)}">
          <td data-label="Protocolo"><b>${esc(c.numero)}</b><small>${type} · ${esc(c.data?.split("-").reverse().join("/"))}</small>
          ${c.origin ? "<small>Origem · "+esc(c.origin)+"</small>" : ""}</td>
          <td data-label="Projeto">${esc(c.projeto)}<small>${esc(c.tag)}</small></td>
          <td data-label="Conta">${esc(c.conta)}</td>
          <td data-label="Solicitante">${esc(c.requesterName)}<small>${esc(c.solicitante)}</small></td>
          <td data-label="Valor"><b>${esc(c.valor)}</b></td>
          <td data-label="Situação"><span class="state ${status==="Recusado pelo BPO"?"Recusado":status}">${esc(c.status)}</span>
          <small>${esc(c.sent ? mail : c.tech)}</small>
          ${status==="Aprovado" ? "<small>"+bpo+"</small>" : ""}
          ${notice ? '<small class="problem">'+esc(notice)+'</small>' : ""}</td>
          <td data-label="Ações"><div class="callActions">${ops}</div></td></tr>`;
      })
      .join("") +
    "</tbody>";
}
el("callsTable").onclick = async (e) => {
  const a = e.target.dataset.action;
  if (!a) return;
  const id = e.target.closest("tr").dataset.id;
  const summary = state.calls.find(c => c.id === id);
  if (!summary || activeActions.has(id)) return;
  activeActions.add(id);
  const button = e.target, label = button.textContent;
  button.disabled = true;
  try {
    if (a === "detail" || a === "redo" || (a === "retry" && !summary.file)) {
      button.textContent = "Abrindo…";
      const c = await api(a === "redo" ? "redo" : "detail", { id });
      if (a === "detail")
        return showCallDetails(c, !c.deliveryId && c.sent && c.file &&
          ((state.approver && c.status === "Pendente") ||
           (state.me.role === "BPO" && c.status === "Aprovado")),
          action => handleCallAction(c, action));
      return await handleCallAction(c, a);
    }
    await handleCallAction(summary, a);
  } finally {
    activeActions.delete(id);
    button.disabled = false;
    button.textContent = label;
  }
};
const activeActions = new Set();
async function handleCallAction(c, a) {
  const id = c.id;
  if (
    a === "retry" &&
    ["Processando", "Erro de armazenamento"].includes(c.tech)
  ) {
    await api("drive", { id });
    if (!c.flowVersion) await api("send", { id });
    return renderCallsTable();
  }
  if (a === "redo" || (a === "retry" && !c.file)) {
    closeModal("callsModal");
    return openModule(c.kind, c, a === "retry");
  }
  if (a === "retry" || a === "notify")
    await api(a === "retry" ? "send" : "notify", { id });
  else {
    const reason = a === "Recusado" ? await refusalReason(c)
      : a === "Cancelado" ? prompt("Justificativa obrigatória") : undefined;
    if (
      (["Recusado", "Cancelado"].includes(a) && !reason?.trim()) ||
      (a === "Aprovado" && !await confirmApproval(c)) ||
      (a === "Cancelado" && !confirm(a + " • " + c.numero + "?"))
    ) return;
    const busy = document.createElement("dialog");
    busy.className = "sending";
    busy.innerHTML = '<div class="spinner"></div><p role="status">Salvando decisão…</p>';
    busy.oncancel = e => e.preventDefault();
    document.body.append(busy);
    busy.showModal();
    try {
      await api("decision", { id, status: a, reason, background: true, previousStatus: c.status });
    } finally { busy.remove(); }
  }
  renderCallsTable();
  return true;
}
async function configure() {
  if (!canEditBudget()) return;
  await api("read");
  const c = state.config,
    box = el("panel");
  if (!c) return;
  const groups = ["bpo", "reembolso", "pagamento"];
  const fields = (k) => (k === "bpo" ? ["to", "cc", "bcc"] : ["to", "cc"]);
  const titles = {
    bpo: "BPO",
    reembolso: "Despesas e reembolsos",
    pagamento: "Pagamento de prestadores",
  };
  box.innerHTML =
    '<button class="btn ghost" style="float:right" id="closeSettings">Fechar</button><h2>Configurações do Sistema</h2><p>Google Workspace • Gmail • DAF – PMI-MG</p><a target="_blank" rel="noopener" href="https://script.google.com/home">Autorizar no Apps Script (execute authorize)</a><label>Pasta do Drive • link ou ID<input id="folder" value="' +
    esc(c.folder) +
    '"></label><a target="_blank" rel="noopener" href="https://drive.google.com/drive/folders/' +
    c.folder +
    '">Abrir pasta salva</a> · <a target="_blank" rel="noopener" href="https://drive.google.com/drive/my-drive">Escolher no Drive e copiar link</a><label><input id="link" type="checkbox" ' +
    (c.link ? "checked" : "") +
    "> Permitir arquivamento acima de 18 MB (envio de anexos por e-mail bloqueado)</label>" +
    `<h3>Prazo de envio e ajuda</h3>
    <label>Dia limite do mês seguinte para notas fiscais de prestadores e despesas
    <input id="deadlineDay" type="number" min="1" max="31" required value="${state.deadlineDay ?? 2}"></label>
    <small>O dia indicado está incluído no prazo. Em meses mais curtos, vale o último dia do mês.</small>
    <label>Link do manual da DAF<input type="url" id="manualUrl" placeholder="https://" value="${esc(state.manualUrl || "")}"></label>` +
    "<h3>Destinatários de e-mail</h3><p>Separe os endereços com ponto e vírgula. As alterações são salvas automaticamente. Use somente caixas autorizadas no Google.</p>" +
    groups
      .map((k) => {
        const input = (x, label) =>
          "<label>" +
          label +
          '<input id="' +
          k +
          x +
          '" type="text" autocomplete="off" placeholder="nome@exemplo.com" value="' +
          esc(c[k][x].join("; ")) +
          '"></label>';
        return (
          '<fieldset style="margin:14px 0;border:1px solid #d6d4df;border-radius:10px;padding:14px"><legend><strong>' +
          titles[k] +
          "</strong></legend>" +
          (k === "bpo"
            ? '<label><input type="checkbox" id="bpoEnabled" ' +
              (c.bpo.enabled ? "checked" : "") +
              "> Enviar o ZIP do chamado ao BPO ao aprovar pagamentos e reembolsos</label>"
            : "<p>Recebe o ZIP na abertura do chamado.</p>") +
          input("to", "Para") +
          "<details " +
          (c[k].cc.length || c[k].bcc?.length ? "open" : "") +
          '><summary style="cursor:pointer">Cópias e endereços ativos</summary>' +
          input("cc", "CC") +
          (k === "bpo" ? input("bcc", "CCO") : "") +
          '<div id="' +
          k +
          'active"></div></details></fieldset>'
        );
      })
      .join("") +
    '<div class="actions">' +
    [
      "Salvar",
      "Testar gravação",
      "Testar e-mail",
      "Migrar navegador",
      "Histórico",
    ]
      .map(
        (t, i) =>
          '<button class="btn primary" data-op="' + i + '">' + t + "</button>",
      )
      .slice(1)
      .join("") +
    '</div><pre id="feedback" role="status">Salvamento automático ativo</pre>';
  box.showModal();
  const disabled = {};
  for (const k of groups) {
    disabled[k] = new Set(c[k].disabled || []);
    const render = () => {
      const list = el(k + "active");
      list.replaceChildren();
      for (const a of new Set(
        fields(k).flatMap((x) =>
          value(k + x)
            .toLowerCase()
            .split(/[,;\s]+/)
            .filter(Boolean),
        ),
      )) {
        const label = document.createElement("label"),
          check = document.createElement("input");
        check.type = "checkbox";
        check.checked = !disabled[k].has(a);
        check.addEventListener("change", () => {
          if (check.checked) disabled[k].delete(a);
          else disabled[k].add(a);
          saver.schedule();
        });
        label.append(check, " Ativo • " + a);
        list.append(label);
      }
    };
    for (const x of fields(k)) el(k + x).addEventListener("input", render);
    render();
  }
  function readConfig() {
    const raw = value("folder").trim();
    const config = {
      folder: raw.match(/folders\/([\w-]+)/)?.[1] || raw,
      link: el("link").checked,
      deadlineDay: Number(value("deadlineDay")),
      manualUrl: value("manualUrl").trim(),
    };
    for (const k of groups)
      config[k] = Object.fromEntries(
        fields(k).map((x) => [
          x,
          value(k + x)
            .split(/[,;\s]+/)
            .filter(Boolean),
        ]),
      );
    config.bpo.enabled = el("bpoEnabled").checked;
    for (const k of Object.keys(disabled))
      config[k].disabled = [...disabled[k]];
    return config;
  }
  const saver = autoSave(
    el("feedback"),
    readConfig,
    async (config) => {
      await api("config", { config });
      box.querySelector('a[href*="drive/folders/"]').href =
        "https://drive.google.com/drive/folders/" + state.config.folder;
    },
    1000,
  );
  box.querySelectorAll("input[id]").forEach((input) => {
    input.oninput = saver.schedule;
    input.onchange = saver.schedule;
  });
  const finish = async () => {
    try {
      await saver.flush();
      box.oncancel = null;
      box.close();
    } catch (e) {
      if (
        confirm(e.message + " Fechar e descartar as alterações não salvas?")
      ) {
        saving.delete(saver);
        box.oncancel = null;
        box.close();
      }
    }
  };
  box.oncancel = (e) => {
    e.preventDefault();
    finish();
  };
  el("closeSettings").onclick = finish;
  box.querySelectorAll("[data-op]").forEach(
    (b) =>
      (b.onclick = async () => {
        const op = Number(b.dataset.op),
          out = el("feedback");
        if (op === 4) {
          out.textContent = JSON.stringify(state.events, null, 2);
          return;
        }
        if (op === 3) return migrate();
        await saver.flush();
        const config = readConfig();
        b.disabled = true;
        out.textContent = "Consultando Google…";
        try {
          const result = await api(["config", "probe", "test"][op], { config });

          el("feedback").textContent = (op ? "" : "Salvo • ") + result;
        } catch (e) {
          out.textContent = e.message;
        } finally {
          b.disabled = false;
        }
      }),
  );
}
async function migrate() {
  const read = (k) => JSON.parse(localStorage.getItem(k) || "[]");
  const rows = read("pmimg_budget_base_v2"),
    calls = read("daf_integrado_chamados_v1"),
    users = read("daf_integrado_users_v1").map(
      ({ email, role, defaultDiretoria }) => ({
        email,
        role,
        defaultDiretoria,
      }),
    );
  if (
    !confirm(
      rows.length +
        " projetos, " +
        calls.length +
        " chamados e " +
        users.length +
        " usuários inativos. Usar somente dados fictícios. Importar sem excluir?",
    )
  )
    return;
  await api("migrate", { rows, calls, users });
  el("feedback").textContent = "Importação concluída. Originais mantidos.";
}

// A revisão das chamadas não substitui a versão dos formulários em edição.
let callsRevision = -1, syncing = false;
async function syncCalls() {
  if (!token || !state.me || syncing || document.hidden) return;
  const session = token;
  syncing = true;
  const status = el("syncStatus");
  try {
    const response = await fetch(window.DAF_API, {
      method:"POST",
      headers:{"Content-Type":"application/json", "X-DAF-Session":"Bearer "+session},
      body:JSON.stringify({action:"sync",since:callsRevision}),
      signal:AbortSignal.timeout(8000)
    });
    const update=await response.json();
    if (session!==token) return;
    if (update.error && /^Sessão/.test(update.error)) {
      status.textContent="Sessão encerrada. Entre novamente para atualizar.";
      return;
    }
    if (!response.ok || !Number.isInteger(update.revision)) throw Error();
    if (update.calls && update.revision>callsRevision) {
      state.calls=update.calls;
      callsRevision=update.revision;
      refreshNotices();
      if (!el("callsModal").classList.contains("hidden")) renderCallsTable();
    }
    status.textContent="Atualização automática ativa";
  } catch {
    status.textContent="Sem sincronização. Tentando reconectar…";
  } finally { syncing=false; }
}
setInterval(syncCalls,1000);
document.addEventListener("visibilitychange",syncCalls);
window.addEventListener("online",syncCalls);

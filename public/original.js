const LOGO_DATA =
  "data:image/png;base64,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";
const DIRECTORIAS = [
  "Presidência - PR",
  "Vice Presidência - VP",
  "Diretoria de Administração & Finanças - DAF",
  "Diretoria de Comunicação - DCM",
  "Diretoria de Filiação - DFV",
  "Diretoria de Programas - DPR",
  "Diretoria de Interiorização e Alianças - DIA",
  "Diretoria de Certificação e Desenvolvimento Profissional – DCER",
];
let currentSession = null;
let activeModule = null;

function normalizeEmail(v) {
  return String(v || "")
    .trim()
    .toLowerCase();
}
function normalizeText(str) {
  return String(str || "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim();
}
function esc(s) {
  return String(s ?? "").replace(
    /[&<>"']/g,
    (m) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        m
      ],
  );
}
function message(id, text, type = "") {
  const el = document.getElementById(id);
  if (!el) return;
  el.innerHTML = text ? `<div class="message ${type}">${esc(text)}</div>` : "";
}
function findUser(email) {
  return getUsers().find(
    (u) => normalizeEmail(u.email) === normalizeEmail(email),
  );
}
function fillSelect(id, values, placeholder = "Selecione") {
  const el = document.getElementById(id);
  if (!el) return;
  const old = el.value;
  el.innerHTML =
    `<option value="">${esc(placeholder)}</option>` +
    values.map((v) => `<option value="${esc(v)}">${esc(v)}</option>`).join("");
  if (values.includes(old)) el.value = old;
}
function init() {
  document.getElementById("loginLogo").src = LOGO_DATA;
  document.getElementById("topLogo").src = LOGO_DATA;

  fillSelect("loginDiretoria", DIRECTORIAS, "Selecione a diretoria do acesso");
  fillSelect("adminDiretoria", DIRECTORIAS, "Selecione a diretoria padrão");
  fillSelect("budgetDiretoria", DIRECTORIAS, "Selecione a diretoria");
  toggleLoginMode();
}
document.addEventListener("DOMContentLoaded", init);

function showLoginTab(tab) {
  if (tab==="login") document.getElementById("passwordForm").reset();
  document
    .getElementById("tabLogin")
    .classList.toggle("active", tab === "login");
  document
    .getElementById("tabPass")
    .classList.toggle("active", tab === "password");
  document
    .getElementById("loginForm")
    .classList.toggle("hidden", tab !== "login");
  document
    .getElementById("passwordForm")
    .classList.toggle("hidden", tab !== "password");
  message("loginMsg", "");
  message("passMsg", "");
}
function toggleLoginMode() {
  const mode = document.getElementById("loginMode")?.value || "email";
  const emailField = document.getElementById("loginEmailField");
  const emailInput = document.getElementById("loginEmail");
  const diretoriaField = document.getElementById("loginDiretoriaField");
  const diretoriaInput = document.getElementById("loginDiretoria");
  const dafDir = "Diretoria de Administração & Finanças - DAF";
  if (emailField)
    emailField.style.display = mode === "diretoria" ? "none" : "block";
  if (emailInput) emailInput.required = mode !== "diretoria";
  if (diretoriaField)
    diretoriaField.style.display = mode === "email" ? "none" : "block";
  if (diretoriaInput) {
    if (mode === "email") {
      diretoriaInput.value = dafDir;
      diretoriaInput.required = false;
    } else {
      diretoriaInput.required = true;
    }
  }
}
function startSession(user, diretoria, persist, loginMode = "email") {
  currentSession = {
    email: normalizeEmail(user.email),
    loginMode,
    role: user.role,
    diretoria,
    canReembolso: !!user.canReembolso,
    canPagamento: !!user.canPagamento,
    canManageUsers: !!user.canManageUsers,
    canEditBudget: !!user.canEditBudget,
  };

  document.getElementById("loginPage").classList.add("hidden");
  document.getElementById("appShell").classList.remove("hidden");
  applyAccessUI();
  showHome();
}
function isAdmin() {
  return !!currentSession?.canManageUsers;
}
function canEditBudget() {
  return (
    !!currentSession?.canEditBudget && currentSession?.role === "DAF_ADMIN"
  );
}
function applyAccessUI() {
  const s = currentSession;
  document.getElementById("currentUserPill").textContent =
    `${s.email} | ${s.diretoria.replace("Diretoria de ", "Dir. ")}`;
  document.getElementById("btnReembolso").disabled = !s.canReembolso;
  document.getElementById("btnPagamento").disabled = !s.canPagamento;
  document.getElementById("homeUsersBtn").disabled = !isAdmin();
  const callsAllowed =
    currentSession?.loginMode === "email" ||
    currentSession?.loginMode === "diretoria";
  const bc = document.getElementById("btnCalls");
  if (bc) {
    bc.disabled = !callsAllowed;
    bc.style.display = callsAllowed ? "inline-flex" : bc.style.display;
    bc.textContent =
      currentSession?.loginMode === "diretoria"
        ? "Acompanhar chamados"
        : "Controle de despesas e pagamentos";
  }
  const hc = document.getElementById("homeCallsBtn");
  if (hc) {
    hc.disabled = !callsAllowed;
    hc.style.display = callsAllowed ? "inline-flex" : hc.style.display;
    hc.textContent =
      currentSession?.loginMode === "diretoria"
        ? "Acompanhar chamados / solicitar edição"
        : "Controle de chamados";
  }
  document.getElementById("btnUsers").style.display = isAdmin()
    ? "inline-flex"
    : "none";
  document.getElementById("btnBudget").style.display = canEditBudget()
    ? "inline-flex"
    : "none";
  document.getElementById("homeBudgetBtn").disabled = !canEditBudget();
  updateNotices();
}
function isDAFDiretoriaName(name) {
  const normalized = String(name || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, "e")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
  return (
    normalized.includes("administracao") &&
    normalized.includes("financas") &&
    normalized.includes("daf")
  );
}
function isRestrictedDiretoriaSession() {
  return (
    currentSession?.loginMode === "diretoria" &&
    !isDAFDiretoriaName(currentSession?.diretoria)
  );
}
function filteredBudgetForSession() {
  const full = getBudgetBase();
  if (!isRestrictedDiretoriaSession()) return full;
  return full.filter(
    (r) =>
      String(r?.diretoria || "").trim() ===
      String(currentSession?.diretoria || "").trim(),
  );
}
function updateNotices() {
  const total = getBudgetBase().length;
  const visible = filteredBudgetForSession().length;
  const restricted = isRestrictedDiretoriaSession();
  const txt = restricted
    ? `Diretoria ativa: ${currentSession?.diretoria || ""}. Acesso por diretoria restrito: os módulos exibem apenas ${visible} projeto(s)/operação(ões) desta diretoria.`
    : `Diretoria ativa: ${currentSession?.diretoria || ""}. Os dois sistemas exibem todos os ${total} projeto(s)/operação(ões) previstos na orçamentação unificada.`;
  const home = document.getElementById("activeNotice");
  if (home) home.textContent = txt;
  const mod = document.getElementById("moduleNotice");
  if (mod) mod.textContent = txt;
  const bn = document.getElementById("budgetNotice");
  if (bn)
    bn.textContent = restricted
      ? `Base atual: ${total} registros. Visualização dos módulos para este login: ${visible} registro(s) da diretoria ${currentSession?.diretoria || ""}.`
      : `Base atual: ${total} registros. Visualização dos módulos: todos os projetos/operações da orçamentação.`;
}
function showHome() {
  document.getElementById("homeView").classList.remove("hidden");
  document.getElementById("moduleView").classList.add("hidden");
  activeModule = null;
}
function openUserAdmin() {
  if (!isAdmin())
    return alert("Apenas executivos/diretor da DAF podem controlar usuários.");
  renderUsersTable();
  resetUserForm();
  document.getElementById("userModal").classList.remove("hidden");
}
function closeModal(id) {
  document.getElementById(id).classList.add("hidden");
}
function resetUserForm() {
  document.getElementById("userFormTitle").textContent = "Novo usuário";
  document.getElementById("editUserEmail").value = "";
  document.getElementById("adminEmail").value = "";
  document.getElementById("adminEmail").disabled = false;
  document.getElementById("adminRole").value = "VOLUNTARIO";
  document.getElementById("adminDiretoria").value =
    "Diretoria de Administração & Finanças - DAF";
  ["adminActive", "adminCanReembolso", "adminCanPagamento"].forEach(
    (id) => (document.getElementById(id).checked = true),
  );
  ["adminCanManage", "adminCanBudget"].forEach(
    (id) => (document.getElementById(id).checked = false),
  );
}
function renderUsersTable() {
  const rows = getUsers()
    .map(
      (u) =>
        `<tr><td>${esc(u.email)}</td><td>${esc(u.role)}</td><td>${esc(u.defaultDiretoria || "")}</td><td>${u.active ? '<span class="status-ok">Ativo</span>' : '<span class="status-no">Inativo</span>'}</td><td>${u.canReembolso ? "Reembolso " : ""}${u.canPagamento ? "Prestadores " : ""}${u.canManageUsers ? "Admin " : ""}${u.canEditBudget ? "Orçamento" : ""}</td><td><button class="btn small ghost" onclick="editUser('${esc(u.email)}')">Editar</button> <button class="btn small ghost" onclick="resetUserPassword('${esc(u.email)}')">Resetar senha</button> <button class="btn small danger" onclick="deleteUser('${esc(u.email)}')">Excluir</button></td></tr>`,
    )
    .join("");
  document.getElementById("usersTable").innerHTML =
    `<thead><tr><th>E-mail</th><th>Perfil</th><th>Diretoria padrão</th><th>Status</th><th>Acessos</th><th>Ações</th></tr></thead><tbody>${rows}</tbody>`;
}
function editUser(email) {
  const u = findUser(email);
  if (!u) return;
  document.getElementById("userFormTitle").textContent = "Editar usuário";
  document.getElementById("editUserEmail").value = u.email;
  document.getElementById("adminEmail").value = u.email;
  document.getElementById("adminEmail").disabled = true;
  document.getElementById("adminRole").value = u.role || "VOLUNTARIO";
  document.getElementById("adminDiretoria").value =
    u.defaultDiretoria || "Diretoria de Administração & Finanças - DAF";
  document.getElementById("adminActive").checked = !!u.active;
  document.getElementById("adminCanReembolso").checked = !!u.canReembolso;
  document.getElementById("adminCanPagamento").checked = !!u.canPagamento;
  document.getElementById("adminCanManage").checked = !!u.canManageUsers;
  document.getElementById("adminCanBudget").checked = !!u.canEditBudget;
}
async function deleteUser(email) {
  if (normalizeEmail(email) === normalizeEmail(currentSession.email))
    return alert("Você não pode excluir o próprio usuário logado.");
  if (!confirm("Excluir usuário cadastrado?")) return;
  await saveUsers(
    getUsers().filter((u) => normalizeEmail(u.email) !== normalizeEmail(email)),
  );
  renderUsersTable();
}
function exportUsersJson() {
  downloadText(
    JSON.stringify(getUsers(), null, 2),
    "usuarios_daf_pmimg.json",
    "application/json;charset=utf-8",
  );
}
async function importUsersJson(file) {
  if (
    !file ||
    !confirm(
      "Substituir a lista de usuários? Novos usuários devem ser importados inativos.",
    )
  )
    return;
  try {
    const arr = JSON.parse(await file.text());
    if (!Array.isArray(arr)) throw new Error("JSON inválido");
    await saveUsers(arr.map(({ password, hash, ...row }) => row));
    renderUsersTable();
    alert("Usuários importados.");
  } catch (e) {
    alert(
      "Não foi possível importar usuários. Use um JSON exportado pelo próprio sistema.",
    );
  }
}

function openBudgetAdmin() {
  if (!canEditBudget())
    return alert(
      "Apenas e-mails administrativos da DAF podem alterar a orçamentação.",
    );
  renderBudgetTable();
  resetBudgetForm();
  document.getElementById("budgetModal").classList.remove("hidden");
  updateNotices();
}
function resetBudgetForm() {
  document.getElementById("budgetFormTitle").textContent = "Novo registro";
  document.getElementById("budgetIndex").value = "";
  document.getElementById("budgetConta").value = "C1";
  [
    "budgetNome",
    "budgetTag",
    "budgetCC",
    "budgetCR",
    "budgetReceita",
    "budgetCusto",
  ].forEach((id) => (document.getElementById(id).value = ""));
  document.getElementById("budgetAno").value = "2026";
  document.getElementById("budgetDiretoria").value =
    currentSession?.diretoria || "Diretoria de Administração & Finanças - DAF";
}
function renderBudgetTable() {
  const base = getBudgetBase();
  const rows = base
    .map(
      (b, i) =>
        `<tr><td>${i + 1}</td><td>${esc(b.diretoria || "")}</td><td>${esc(b.nome || "")}</td><td>${esc(b.tag || "")}</td><td>${esc(b.centroCusto || "")}</td><td>${esc(b.centroReceita || "")}</td><td>${esc(b.conta || "Não definida")}</td><td>${esc(b.budgetReceita || "")}</td><td>${esc(b.budgetCusto || "")}</td><td>${esc(b.ano || "")}</td><td><button class="btn small ghost" onclick="editBudgetRecord(${i})">Editar</button> <button class="btn small danger" onclick="deleteBudgetRecord(${i})">Excluir</button></td></tr>`,
    )
    .join("");
  const tbl = document.getElementById("budgetTable");
  if (tbl)
    tbl.innerHTML = `<thead><tr><th>#</th><th>Diretoria</th><th>Nome</th><th>Tag</th><th>CC</th><th>CR</th><th>Conta</th><th>Budget Receita</th><th>Budget Custo</th><th>Ano</th><th>Ações</th></tr></thead><tbody>${rows}</tbody>`;
}
function inferDirCode(tag) {
  return (
    (String(tag || "").match(/PMIMG-(?:PRJ|OPE)-([A-Z]+)-/) || [])[1] || ""
  );
}
async function saveBudgetRecord() {
  const base = getBudgetBase();
  const idx = document.getElementById("budgetIndex").value;
  const rec = {
    diretoria: document.getElementById("budgetDiretoria").value,
    nome: document.getElementById("budgetNome").value.trim(),
    tag: document.getElementById("budgetTag").value.trim(),
    conta: document.getElementById("budgetConta").value,
    centroCusto: document.getElementById("budgetCC").value.trim(),
    centroReceita: document.getElementById("budgetCR").value.trim(),
    budgetReceita:
      document.getElementById("budgetReceita").value.trim() || "R$ 0,00",
    budgetCusto:
      document.getElementById("budgetCusto").value.trim() || "R$ 0,00",
    ano: document.getElementById("budgetAno").value.trim() || "2026",
  };
  rec.diretoriaCodigo = inferDirCode(rec.tag);
  if (!rec.diretoria || !rec.nome || !rec.tag)
    return alert(
      "Informe diretoria, nome do projeto/operação e Nº do projeto/operação.",
    );
  if (idx === "") base.push(rec);
  else base[Number(idx)] = rec;
  await saveBudgetBase(base);
  resetBudgetForm();
  alert("Orçamentação atualizada e sincronizada nos dois módulos.");
}
function editBudgetRecord(i) {
  const b = getBudgetBase()[i];
  if (!b) return;
  document.getElementById("budgetFormTitle").textContent = "Editar registro";
  document.getElementById("budgetIndex").value = i;
  document.getElementById("budgetDiretoria").value = b.diretoria || "";
  document.getElementById("budgetNome").value = b.nome || "";
  document.getElementById("budgetTag").value = b.tag || "";
  document.getElementById("budgetConta").value = b.conta || "";
  document.getElementById("budgetCC").value = b.centroCusto || "";
  document.getElementById("budgetCR").value = b.centroReceita || "";
  document.getElementById("budgetReceita").value = b.budgetReceita || "";
  document.getElementById("budgetCusto").value = b.budgetCusto || "";
  document.getElementById("budgetAno").value = b.ano || "2026";
}
async function deleteBudgetRecord(i) {
  if (!confirm("Excluir este registro da base unificada?")) return;
  const base = getBudgetBase();
  base.splice(i, 1);
  await saveBudgetBase(base);
}
function exportBudgetJson() {
  downloadText(
    JSON.stringify(getBudgetBase(), null, 2),
    "orcamentacao_unificada_pmimg.json",
    "application/json;charset=utf-8",
  );
}
async function importBudgetFile(file) {
  if (!file) return;
  if (
    !confirm(
      "Importar este arquivo irá substituir a base de orçamentação unificada. Deseja continuar?",
    )
  )
    return;
  try {
    const text = await file.text();
    let rows;
    if (file.name.toLowerCase().endsWith(".json")) rows = JSON.parse(text);
    else rows = parseBudgetCsv(text);
    if (!Array.isArray(rows) || !rows.length) throw new Error("sem registros");
    const normalized = normalizeBudgetRows(rows);
    await saveBudgetBase(normalized);
    alert("Orçamentação importada e sincronizada.");
  } catch (e) {
    alert(
      "Não foi possível importar. Use JSON exportado pelo sistema ou CSV com colunas de diretoria, nome, tag, centroCusto, centroReceita, budgetReceita, budgetCusto, ano.",
    );
  }
}
function parseBudgetCsv(text) {
  const lines = text.split(/\r?\n/).filter((l) => l.trim());
  if (lines.length < 2) return [];
  const sep = lines[0].includes(";") ? ";" : ",";
  const head = lines[0].split(sep).map((h) => h.trim());
  return lines.slice(1).map((line) => {
    const cols = line.split(sep).map((c) => c.trim());
    const o = {};
    head.forEach((h, i) => (o[h] = cols[i] || ""));
    return o;
  });
}
function normalizeBudgetRows(rows) {
  return rows
    .map((r) => ({
      diretoria:
        r.diretoria || r["Diretoria"] || r["Diretoria responsável"] || "",
      nome:
        r.nome ||
        r["Nome do projeto/operação"] ||
        r["Nome do Projeto"] ||
        r["Projeto"] ||
        "",
      tag:
        r.tag ||
        r["Nº do projeto/operação"] ||
        r["Nº do Projeto / Operação"] ||
        r["Numero"] ||
        "",
      conta: String(r.conta ?? r.Conta ?? r.CONTA ?? "").trim().toUpperCase(),
      centroCusto: r.centroCusto || r["Centro de Custo"] || r.cc || "",
      centroReceita: r.centroReceita || r["Centro de Receita"] || r.cr || "",
      budgetReceita:
        r.budgetReceita || r["Budget Receita"] || r["Receita"] || "R$ 0,00",
      budgetCusto:
        r.budgetCusto || r["Budget Custo"] || r["Custo"] || "R$ 0,00",
      ano: r.ano || r["Ano"] || "2026",
      diretoriaCodigo:
        r.diretoriaCodigo ||
        inferDirCode(r.tag || r["Nº do projeto/operação"] || ""),
    }))
    .filter((r) => r.nome && r.tag);
}
async function openCallsControl() {
  await api("read");
  if (!currentSession)
    return alert("Faça login para visualizar o controle de chamados.");
  document.getElementById("callsModal").classList.remove("hidden");


  renderCallsTable();
}
function clearCallFilters() {
  for (const id of ["lookup","callAccount","callStatus","callDateFrom","callDateTo"])
    document.getElementById(id).value = "";
  renderCallsTable();
}
function togglePending() {
  const select = document.getElementById("callStatus");
  select.value = select.value === "Pendente" ? "" : "Pendente";
  renderCallsTable();
}
function filteredCalls() {
  const account = document.getElementById("callAccount").value;
  const status = document.getElementById("callStatus").value;
  const from = document.getElementById("callDateFrom")?.value || "";
  const to = document.getElementById("callDateTo")?.value || "";
  return getCalls()
    .filter((c) => {
      const term = normalizeText(document.getElementById("lookup").value);
      if (
        term &&
        !normalizeText(
          [
            c.numero,
            c.solicitante,
            c.requesterName,
            c.diretoria,
            c.projeto,
            c.favorecido,
            c.tag,
            c.conta,
            c.status,
          ].join(" "),
        ).includes(term)
      )
        return false;
      if (from && c.data < from) return false;
      if (to && c.data > to) return false;
      if (
        currentSession?.loginMode === "diretoria" &&
        c.diretoria !== currentSession.diretoria
      )
        return false;
      if (account && c.conta !== account) return false;
      if (status && c.status !== status) return false;
      return true;
    })
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
}
function exportCallsCsv() {
  const headers = [
    "numero",
    "kind",
    "data",
    "pay",
    "diretoria",
    "projeto",
    "tag",
    "conta",
    "valor",
    "favorecido",
    "solicitante",
    "status",
    "tech",
    "decidedBy",
    "decidedAt",
    "reason",
    "origin",
  ];
  const csv = [headers.join(";")]
    .concat(
      filteredCalls().map((r) =>
        headers
          .map(
            (h) =>
              '"' +
              String(r[h] || "")
                .replace(/^[=+@-]/, "'$&")
                .replace(/"/g, '""') +
              '"',
          )
          .join(";"),
      ),
    )
    .join("\n");
  downloadText(
    csv,
    "controle_despesas_pagamentos.csv",
    "text/csv;charset=utf-8",
  );
}

function downloadText(text, filename, type = "text/plain;charset=utf-8") {
  const blob = new Blob([text], { type });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    URL.revokeObjectURL(a.href);
    a.remove();
  }, 500);
}

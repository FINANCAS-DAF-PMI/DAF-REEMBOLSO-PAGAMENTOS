import validarPrazo from "../public/prazo.js";
import { bpoMessage } from "./bpo.mjs";
function dirCodeFromName(name) {
  const code = name.match(/\b(PR|VP|DAF|DCM|DFV|DPR|DIA|DCER)\b/i);
  if (code) return code[1].toUpperCase();
  const n = normalizeText(name);
  if (n.includes("administracao") || n.includes("financas") || / daf$/.test(n))
    return "DAF";
  if (n.includes("presidencia") && !n.includes("vice")) return "PR";
  if (n.includes("vice")) return "VP";
  if (n.includes("comunicacao")) return "DCM";
  if (n.includes("filiacao")) return "DFV";
  if (n.includes("programas")) return "DPR";
  if (n.includes("interiorizacao") || n.includes("aliancas")) return "DIA";
  if (n.includes("certificacao") || n.includes("desenvolvimento"))
    return "DCER";
  const m = String(name || "").match(/-\s*([A-Z]{2,5})\s*$/);
  return m ? m[1].replace(/[^A-Z]/g, "") : "DAF";
}
export function makePortalEmailSubject(c) {
  return [
    "CHAMADO " + c.status.toUpperCase(),
    c.kind === "pagamento" ? "Pagamento de prestador" : "Despesa reembolsável",
    c.numero,
    c.projeto,
    c.valor,
  ].join(" - ").replace(/[\r\n]/g, " ");
}
const normalizeText = (s) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

export const email = (s) =>
  typeof s === "string" && /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(s);
export function check(ok, msg = "Acesso negado") {
  if (!ok) throw Object.assign(Error(msg), { safe: true });
}
export function routes(r) {
  const seen = new Set(),
    out = {};
  for (const k of ["to", "cc", "bcc"]) {
    out[k] = r[k]
      .map((x) => x.trim().toLowerCase())
      .filter((x) => {
        check(email(x), "E-mail inválido");
        if (!seen.has(x)) {
          seen.add(x);
          return true;
        }
      });
  }
  out.disabled = [
    ...new Set(
      (r.disabled || [])
        .map((a) => a.trim().toLowerCase())
        .filter((a) => seen.has(a)),
    ),
  ];
  return out;
}
export function initial() {
  const r = { to: [], cc: [], bcc: [], disabled: [] };
  return {
    revision: 0,
    users: [],
    budget: [],
    calls: [],
    drafts: {},
    events: [],
    seq: {},
    config: {
      deadlineDay: 2, manualUrl: "",
      folder: process.env.DRIVE_FOLDER_ID || "CONFIGURE_A_PASTA",
      bpo: { ...structuredClone(r), enabled: false },
      reembolso: structuredClone(r),
      pagamento: structuredClone(r),
      link: false,
    },
  };
}
export const admin = (u) => u.role === "DAF_ADMIN" && u.canEditBudget === true;
export const approver = (u) =>
  ["APROVADORES", "DAF_ADMIN"].includes(u.role) || u.canApproveCalls === true;
export const allowed = (u, k) =>
  k === "pagamento"
    ? u.canPagamento === true
    : k === "reembolso" && u.canReembolso === true;
export const canViewBudget = u =>
  /(?:^|[-–—]\s*)DAF$/i.test((u.defaultDiretoria || "").trim());
export const budget = (s, u) =>
  u.role === "DIRETORIA" && !canViewBudget(u)
    ? s.budget.filter((b) => b.diretoria === u.defaultDiretoria)
    : s.budget;
export const bpoRefusal = "Recusado pelo BPO";
export const refused = status => status === "Recusado" || status === bpoRefusal;
export const visible = (c, u) =>
  c.owner === u.email ||
  (u.role !== "DIRETORIA" &&
    (approver(u) || (u.role === "BPO" && (c.status === "Aprovado" || (c.status === bpoRefusal && c.decidedBy === u.email))))) ||
  (u.role === "DIRETORIA" && c.diretoria === u.defaultDiretoria);
export function calendar(now) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("pt-BR", {
      timeZone: "America/Sao_Paulo",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    })
      .formatToParts(now)
      .map((x) => [x.type, x.value]),
  );
  return p.year + "-" + p.month + "-" + p.day;
}
export function register(s, u, p, now = new Date()) {
  const { id, kind, draft, origin } = p;
  check(allowed(u, kind) && /^[a-f0-9-]{36}$/.test(id));
  const old = s.calls.find((c) => c.id === id);
  if (old) {
    check(
      old.owner === u.email &&
        old.kind === kind &&
        (!p.email || old.solicitante === p.email.trim().toLowerCase()) &&
        JSON.stringify(old.draft) === JSON.stringify(draft),
      "Operação já registrada com outros dados. Consulte chamados.",
    );
    return old;
  }
  const b = budget(s, u).find(
    (b) => b.tag === draft.header.tag && b.nome === draft.header.project,
  );
  check(b, "Projeto ou TAG fora da orçamentação");

  const { header: h, bank, expenses, attachments } = draft;
  check(
    h.dir === b.diretoria && (h.revenueCenter ?? "") === (b.centroReceita ?? ""),
    "Diretoria ou centro de receita divergente. Selecione novamente o projeto.",
  );
  check(
    h.requestDate === calendar(now),
    "Data de abertura mudou. Reabra o formulário.",
  );
  check(
    h.cc &&
      h.cc === b.centroCusto &&
      h.requestDate &&
      bank.doc &&
      (bank.pix || (bank.bankName && bank.account && bank.agency)),
    "Centro de custo, data ou dados bancários inválidos",
  );
  check(
    expenses.every(
      (e) =>
        e.valueBRL > 0 &&
        e.classification &&
        e.description &&
        e.supplier &&
        (kind !== "pagamento" || e.supplierDoc) &&
        attachments.some((a) => a.expenseId === e.id),
    ),
    "Falta comprovante ou classificação por item",
  );
  expenses.forEach((item,index) => {
    const error = validarPrazo(kind,item,h.requestDate,s.config.deadlineDay);
    check(!error, "Item "+(index+1)+": "+error);
  });
  const payment = h.paymentDateISO || h.paymentDateBR?.split("/").reverse().join("-");
  const parsed = new Date(payment + "T00:00:00Z");
  check(
    /^\d{4}-\d{2}-\d{2}$/.test(payment) &&
      Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === payment &&
      payment > h.requestDate &&
      (!h.paymentDateBR || h.paymentDateBR === payment.split("-").reverse().join("/")),
    "A data de pagamento deve ser válida e no mínimo um dia após a solicitação.",
  );
  check(
    typeof h.requesterName === "string" && h.requesterName.trim().length > 0,
    "Informe o nome do solicitante.",
  );
  if (kind === "reembolso")
    check(draft.justification?.trim(), "Justificativa obrigatória");
  if (kind === "pagamento") {
    check(
      h.paymentDateISO && (!h.emergency || h.emergencyReason?.trim()),
      "Confira a data e o motivo",
    );
    const day = new Date(h.requestDate + "T12:00:00Z");
    day.setUTCDate(day.getUTCDate() + ((4 - day.getUTCDay() + 7) % 7 || 7));
    const standard = day.toISOString().slice(0, 10);
    check(
      h.futureDate
        ? !h.emergency && h.paymentDateISO > standard
        : h.emergency || h.paymentDateISO === standard,
      "Data de pagamento inválida",
    );
  }
  const solicitante = String(p.email ?? (u.role === "DIRETORIA" ? "" : u.email))
    .trim()
    .toLowerCase();
  check(
    email(solicitante) &&
      draft.bank.beneficiaryName &&
      draft.expenses.length &&
      draft.attachments.length &&
      draft.attachments.every(
        (a) => a.name && /^data:.*;base64,.+/.test(a.dataUrl),
      ),
    "Verifique solicitante, favorecido, despesas e documentos",
  );
  const total = draft.expenses.reduce((v, e) => v + Number(e.approved), 0);
  check(total > 0 && Number.isFinite(total), "Valor inválido");
  if (origin) {
    check(
      s.calls.some(
        (c) =>
          c.numero === origin &&
          refused(c.status) &&
          visible(c, u) &&
          c.kind === kind,
      ),
    );
    check(!s.calls.some(c => (c.numero === origin && c.origin) || c.origin === origin),
      "Este chamado já foi refeito. Só é permitido refazer uma vez.");
  }
  const data = calendar(now),
    prefix =
      (kind === "pagamento" ? "PAG" : "DESP") +
      dirCodeFromName(b.diretoria) +
      data.slice(2, 4);
  let n = s.seq[prefix] || 0;
  for (const c of s.calls)
    if (c.numero.startsWith(prefix))
      n = Math.max(n, Number(c.numero.slice(prefix.length)) || 0);
  s.seq[prefix] = ++n;
  check(Number.isSafeInteger(n), "Sequência inválida");
  const numero = prefix + String(n).padStart(3, "0");
  const c = {
    id,
    numero,
    kind,
    origin,
    owner: u.email,
    solicitante,
    data,
    createdAt: now.toISOString(),
    diretoria: b.diretoria,
    projeto: b.nome,
    contaRelatorio: b.conta || "",
    tag: b.tag,
    favorecido: draft.bank.beneficiaryName,
    valor: total.toLocaleString("pt-BR", {
      style: "currency",
      currency: "BRL",
    }),
    draft,
    status: "Pendente",
    tech: "Aguardando processamento",
    folder: s.config.folder,
    month:
      data.slice(5, 7) +
      "_" +
      data.slice(0, 4) +
      (kind === "pagamento" ? " - Prestadores" : " - Reembolso"),

  };
  c.emailBody = bpoMessage(c).body;
  c.emailSubject = makePortalEmailSubject(c);
  s.calls.push(c);
  return c;
}

// Na versão anterior, os dois campos por módulo eram do BPO e a rota interna era comum.
export function splitEmailGroups(config) {
  if (config.bpo) return config;
  const empty = { to: [], cc: [], bcc: [], disabled: [] };
  const local = config.internal || empty;
  const same =
    JSON.stringify(config.pagamento) === JSON.stringify(config.reembolso);
  const shared =
    same &&
    config.pagamento &&
    JSON.stringify(config.pagamento) !== JSON.stringify(local);
  return {
    folder: config.folder,
    link: config.link,
    reembolso: structuredClone(local),
    pagamento: structuredClone(local),
    bpo: {
      ...structuredClone(shared ? config.pagamento : empty),
      enabled: false,
    },
    previousBpo: { pagamento: config.pagamento, reembolso: config.reembolso },
  };
}

import { bpoMessage } from "./bpo.mjs";
import { approver, bpoRefusal, refused, check, email, makePortalEmailSubject, routes } from "./rules.mjs";
import nomeDAF from "../public/nomes.js";
export const footer =
  "Esta é uma mensagem automática gerada com o auxílio de inteligência artificial. Por favor, não responda a este e-mail.";
const esc = (s) =>
  String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
const date = (s) => s.split("-").reverse().join("/");
export function message(subject, text) {
  const body = text.replaceAll(footer, "").trim();
  const html = body
    .split("\n")
    .map((line) => {
      const m = line.match(/^(\d+\. [^:]+): (.*)$/);
      return m
        ? '<table role="presentation" width="100%" style="border-collapse:collapse"><tr><td width="42%" style="background:#f2effa;padding:5px">' +
            esc(m[1]) +
            '</td><td style="padding:5px">' +
            esc(m[2]) +
            "</td></tr></table>"
        : esc(line) + "<br>";
    })
    .join("");
  return {
    subject: subject.replace(/[\r\n]/g, " "),
    body: body + "\n\n" + footer,
    htmlBody:
      '<div style="max-width:620px;margin:auto;font:16px/1.5 Arial,sans-serif;color:#192940"><div style="background:#4f17a8;color:white;padding:15px;font-size:19px">DAF – PMI-MG</div><div style="padding:16px;overflow-wrap:anywhere">' +
      html +
      '</div><p style="border-top:1px solid #ccc;padding:12px;color:#555;font-size:13px">' +
      footer +
      "</p></div>",
  };
}
export function recipients(s, c, type) {
  const valid = (addr) =>
    email(addr) && !s.users.some((u) => u.email === addr && !u.active);
  const group = s.config[c.kind];
  const internal = process.env.DAF_APPROVER_EMAILS?.toLowerCase()
    .split(/[,;\s]+/)
    .filter(Boolean);
  const r =
    type === "approvers"
      ? routes(group)
      : type === "bpo"
        ? routes(s.config.bpo)
        : { to: [c.solicitante], cc: [], bcc: [] };
  if (type === "requester" && process.env.DAF_REQUESTER_EMAILS) {
    const permitted=process.env.DAF_REQUESTER_EMAILS.toLowerCase().split(/[,;\s]+/).filter(Boolean);
    check(permitted.includes(c.solicitante.toLowerCase()),"Solicitante fora da lista autorizada.");
  }
  const blocked = new Set(r.disabled || []);
  if (type === "approvers") {
    r.bcc = [];
    const permitted = (a) =>
      s.users.some(
        (u) => u.email === a && u.active && approver(u) && u.role !== "BPO",
      ) &&
      (!internal || internal.includes(a));
    check(
      [...r.to, ...r.cc].every(
        (a) => blocked.has(a) || !valid(a) || permitted(a),
      ),
      "Revise as caixas internas autorizadas.",
    );
  }
  const result = {};
  for (const f of ["to", "cc", "bcc"])
    result[f] = [...new Set(r[f].filter((a) => valid(a) && !blocked.has(a)))];
  check(
    result.to.length,
    "Sem destinatário principal ativo. Confira a configuração de " + type + ".",
  );
  return result;
}
export function compose(c, type) {
  const subject = makePortalEmailSubject(c);
  const summary = [
    "Número do chamado: " + c.numero,
    "Projeto: " + c.tag + " - " + c.projeto,
    "Tipo de solicitação: " +
      (c.kind === "pagamento"
        ? "Pagamento de prestadores"
        : "Reembolso de despesas"),
    "Data da solicitação: " + date(c.data),
    "Valor total: " + c.valor,
    "Status: " + c.status,
  ].join("\n");
  const name = c.draft.header.requesterName || c.solicitante;
  const greeting = "Olá, " + name + ".\n\n";
  const sign =
    "\n\nAtenciosamente,\nDiretoria de Administração e Finanças (DAF)";
  if (type === "bpo") return { subject, ...bpoMessage(c) };
  if (c.status === bpoRefusal && type === "requester")
    return message(subject, greeting +
      "Após a aprovação do chamado, o setor responsável pelo pagamento (BPO) identificou uma irregularidade e recusou a solicitação.\n\n" +
      "Motivo informado pelo BPO: " + c.reason + "\n\n" + summary + sign);
  if (c.status === "Recusado" && type === "requester")
    return message(subject, greeting + "Sua solicitação foi recusada.\n\nMotivo da recusa: " +
      c.reason + "\n\n" + summary + sign);
  if (type === "approvers" && c.status === "Aprovado")
    return message(
      subject,
      "A análise foi concluída. O chamado e os comprovantes seguem no ZIP anexo.\n\n" +
        summary +
        sign,
    );
  if (type === "approvers")
    return message(
      subject,
      "O chamado e os comprovantes seguem no ZIP anexo. Acesse o controle de chamados para analisar a solicitação.\n\n" +
        summary +
        sign,
    );
  if (c.status === "Aprovado")
    return message(
      subject,
      "Sua solicitação foi aprovada.\n\n" + greeting + summary +
        "\nData prevista de pagamento: " +
        (c.draft.header.paymentDateBR || date(c.draft.header.paymentDateISO || "") || "Não informada") +
        sign,
    );
  if (c.status === "Pendente")
    return message(
      subject,
      greeting +
        "Sua solicitação foi registrada com sucesso e encaminhada para análise.\n\nConfira abaixo os dados da solicitação.\n\n" +
        summary +
        "\n\nVocê receberá novas notificações conforme o andamento da sua solicitação." +
        sign,
    );
  return message(
    subject,
    greeting + summary + (c.reason ? "\nMotivo: " + c.reason : "") + sign,
  );
}
export async function processCall(s, c, save, google) {
  const stopped = c.status === "Cancelado" || refused(c.status);
  c.dispatch ??= {};
  c.pending = [];
  if (stopped && c.file) {
    const name = nomeDAF(c, "zip");
    if (c.file.name !== name) {
      try {
        const file = await google("rename", {
          id: c.file.id,
          hash: c.file.hash,
          name,
          previous: c.file.name,
          individualFolder: c.individualFolder,
        });
        check(file?.name === name && file.id === c.file.id);
        c.file.name = name;
        if (file.individualFolder) c.individualFolder = file.individualFolder;
      } catch {
        c.pending.push("Renomeação no Drive");
      }
      await save(
        c.pending.length ? "Renomeação pendente" : "Arquivo renomeado",
        c,
        { name, reason: c.reason },
      );
    }
  }
  const jobs = ["requester"];
  if (
    c.status === "Pendente" ||
    (c.status === "Aprovado" &&
      c.dispatch.approvers?.ok === false &&
      s.config[c.kind])
  )
    jobs.push("approvers");
  // Apenas decisões tomadas com o envio ativo podem gerar pagamento.
  if (c.status === "Aprovado" && c.bpoEligible === true) jobs.push("bpo");
  for (const type of jobs) {
    const job = type === "requester" ? c.status : type;
    if (
      c.dispatch[job]?.ok ||
      (type === "requester" && c.notified === c.status)
    )
      continue;
    const key = c.id + "v2" + (job === bpoRefusal ? "RecusadoBPO" : job);
    let destination,
      details = { type, status: c.status };
    try {
      if (type === "bpo")
        check(
          s.config.bpo?.enabled === true,
          "Envio ao BPO desativado nas configurações.",
        );
      if (type === "bpo") {
        // Repetições devem manter a conta usada na primeira tentativa de envio.
        const conta = c.conta || c.contaRelatorio || s.budget.find(b => b.tag === c.tag)?.conta;
        check(["C1", "C2"].includes(conta),
          "Defina C1 ou C2 na orçamentação do projeto e clique em Retomar notificação.");
        c.conta = conta;
        details.conta = conta;
      }
      destination = recipients(s, c, type);
      if (type === "approvers")
        check(
          s.config[c.kind] &&
            c.validated &&
            c.file?.id &&
            c.file.hash &&
            !c.link,
          "ZIP interno indisponível ou acima do limite.",
        );
      if (type === "bpo")
        check(
          c.status === "Aprovado" &&
            c.validated &&
            c.decidedAt &&
            c.decidedBy &&
            c.file?.id &&
            c.file.hash &&
            !c.link &&
            c.draft.attachments.every((a) => a.dataUrl),
          "Documentos ou aprovação pendentes",
        );
    } catch (e) {
      c.pending.push(
        type +
          ": " +
          (e.safe ? e.message : "Verifique os destinatários e documentos"),
      );
      await save("Envio bloqueado", c, {
        ...details,
        reason: c.pending.at(-1),
      });
      continue;
    }
    details = { ...details, ...destination };
    c.dispatch[job] = {
      attempted: true,
      ok: false,
      at: new Date().toISOString(),
    };
    await save("Tentativa de envio", c, details);
    try {
      const response = await google("dispatch", {
        key,
        type,
        destination,
        ...compose(c, type),
        ...(type === "approvers" ? { file: c.file } : {}),
        ...(type === "bpo"
          ? {
              file: c.file,
              approved: true,
              kind: c.kind,
              proofs: c.draft.attachments.length,
            }
          : {}),
      });
      check(response === "aceito", "Confirmação pendente");
      c.dispatch[job] = { ok: true, at: new Date().toISOString() };
      if (type === "requester") c.notified = c.status;
    } catch (e) {
      c.pending.push(
        { requester: "Solicitante", approvers: "Aprovadores", bpo: "BPO" }[
          type
        ] +
          ": " +
          (e.safe ? e.message : "Envio pendente"),
      );
    }
    await save(c.dispatch[job].ok ? "Envio aceito" : "Falha de envio", c, {
      ...details,
      result: c.dispatch[job].ok ? "aceito" : c.pending.at(-1),
    });
  }
  c.tech = c.pending.length
    ? "Confirmação pendente"
    : "Envio aceito pelo serviço";
  await save("Processamento de comunicações", c, { pending: c.pending });
}

import { readFileSync } from "node:fs";

const logoPmi = readFileSync(new URL("./pmi.png", import.meta.url)).toString("base64");
const signature = "Diretoria de Administração e Finanças (DAF)";
const notice = "Mensagem gerada automaticamente pelo sistema DAF do PMI-MG.";
const escape = value => String(value ?? "—").replaceAll("&", "&amp;")
  .replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll("\n","<br>");

export function bpoMessage(c) {
  const {header:h, bank:b={}, justification} = c.draft;
  const title = c.kind === "pagamento" ? "Pagamento de prestador" : "Despesa reembolsável";
  const account = c.conta || c.contaRelatorio || "Não definida";
  const bank = [
    b.bankName && "Banco: " + b.bankName,
    b.agency && "Agência: " + b.agency,
    b.account && "Conta do favorecido: " + b.account,
    "Conta de pagamento: " + account,
  ].filter(Boolean).join("\n");
  const rows = [
    ["Projeto ou operação", c.projeto],
    ["Código do projeto", c.tag],
    ["Centro de custo", h.cc],
    ["Valor total", c.valor],
    ["Data de pagamento", h.paymentDateBR || h.paymentDateISO?.split("-").reverse().join("/")],
    ["Beneficiário", b.beneficiaryName || c.favorecido],
    ["CPF / CNPJ", b.doc],
    ["Forma de pagamento", b.pix ? "Chave Pix: " + b.pix : "Transferência bancária"],
    ["Dados bancários", bank],
    ["Solicitante", h.requesterName || c.solicitante],
    ["Observações", [justification, h.emergencyReason].filter(Boolean).join("\n") || "Sem observações."],
  ];
  const body = [
    title + " • " + c.numero,
    ...rows.map(([k,v],i) => (i+1) + ". " + k + ": " + (v || "—")),
    "", signature, "PMI Minas Gerais", notice,
  ].join("\n");
  const lines = rows.map(([key,value],i) =>
    `<tr style="background:${i===8?"#f0ebfb":i%2?"#f7f8fb":"#fff"}">
      <th scope="row" align="left" valign="top" style="padding:12px;width:39%;font-size:13px;color:#50446c">${i+1}. ${key}</th>
      <td style="padding:12px;overflow-wrap:anywhere;font-weight:${[3,8].includes(i)?700:400}">${escape(value)}</td></tr>`
  ).join("");
  return {body,logoPmi,htmlBody:
    `<div style="max-width:640px;margin:auto;color:#211c34;font:15px/1.5 Arial,sans-serif;border:1px solid #e6e1f2">
      <div style="background:#35116f;color:white;padding:22px;border-top:5px solid #ff610f">
        <div style="font-size:12px;letter-spacing:1px">CHAMADO APROVADO • ${escape(c.numero)}</div>
        <div style="font-weight:700;font-size:23px">${title}</div>
      </div>
      <table width="100%" style="border-collapse:collapse;font:inherit">${lines}</table>
      <div style="padding:20px;border-top:1px solid #e6e1f2">
        <img width="180" alt="PMI Minas Gerais" src="cid:pmi" style="display:block;margin-bottom:12px">
        <strong>${signature}</strong>
        <p style="font-size:12px;color:#565266">${notice}</p>
      </div></div>`};
}

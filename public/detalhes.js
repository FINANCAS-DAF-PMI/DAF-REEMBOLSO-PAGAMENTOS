function showCallDetails(c, canDecide, decide, review = false) {
  const box = document.createElement("dialog");
  box.className = "callSheet";
  box.setAttribute("aria-labelledby","callTitle");
  const {header:h={},bank:b={},expenses=[],attachments=[],approvals={},justification}=c.draft || {};
  const money = n => Number(n || 0).toLocaleString("pt-BR",{style:"currency",currency:"BRL"});
  const date = s => s?.split("-").reverse().join("/");
  const stamp = s => s && new Date(s).toLocaleString("pt-BR",{timeZone:"America/Sao_Paulo"});
  const fields = rows => `<dl>${rows.filter(([,v])=>v!=null && v!=="").map(([label,v])=>`<div><dt>${esc(label)}</dt><dd>${esc(v)}</dd></div>`).join("")}</dl>`;
  const section = (title, body) => `<section><h3>${esc(title)}</h3>${body}</section>`;
  const type = c.kind==="pagamento" ? "Pagamento de prestador" : "Despesa reembolsável";
  const files = id => attachments.map((a,i)=> {
    if ((expenses.some(e=>e.id===a.expenseId) ? a.expenseId : null)!==id) return "";
    return `<div class="proof"><span>${i+1}. ${esc(a.name)}${a.size?` · ${Math.ceil(a.size/1024)} KB`:""}</span>${a.dataUrl?`<button class="btn small ghost" data-proof="${i}">Visualizar</button>`:"Arquivo indisponível"}</div>`;
  }).join("");
  const totals = new Map();
  const items = expenses.map((e,i)=>{
    const net = Number(e.approved ?? e.valueBRL);
    totals.set(e.classification,(totals.get(e.classification)||0)+net);
    return `<article><h4>${i+1}. ${esc(e.description)} <strong>${money(net)}</strong></h4>`+fields([
      ["Classificação",e.classification],["Data",date(e.date)],["Fornecedor",e.supplier],["CPF / CNPJ",e.supplierDoc],
      ["Valor original",e.valueOriginal!=null?`${e.currency||"BRL"} ${e.valueOriginal}`:""],["Câmbio",e.exchange],
      ["Valor bruto",money(e.valueBRL)],["Glosa",e.glosa!=null?money(e.glosa):""],["Valor solicitado",money(net)]
    ])+files(e.id)+"</article>";
  }).join("");
  const ancestors = c.previousNumbers || (c.origin ? [c.origin] : []);
  const previous = ancestors.length ? `<div class="lineage"><b>Chamados anteriores</b> ${ancestors.map(esc).join(" → ")}</div>` : "";
  const history=(c.history||[]).map(e=>`<li>${esc(e.action)} · ${esc(stamp(e.at))} · ${esc(e.user)}</li>`).join("");
  const zip = /^[\w-]+$/.test(c.file?.id||"") ? `<a href="https://drive.google.com/file/d/${c.file.id}/view" target="_blank" rel="noopener noreferrer">Abrir ZIP original no Drive</a>` : "";
  box.innerHTML = `<header><div><small>${type}${review ? "" : " · " + esc(c.status)}</small><h2 id="callTitle">${review ? "Revise a solicitação" : esc(c.numero)}</h2></div><strong>${esc(c.valor)}</strong><button class="btn ghost" autofocus>Fechar</button></header><main>
    ${previous}
    ${section(c.projeto || "Projeto",fields([
      ["Conta do projeto",c.conta],["TAG",c.tag],["Diretoria",c.diretoria],["Centro de custo",h.cc],["Centro de receita",h.revenueCenter],["Orçamento",!review && window.canViewBudget ? h.budgetInfo : null],
      ["Data da solicitação",date(c.data)],["Pagamento previsto",h.paymentDateBR||date(h.paymentDateISO)],["Agendamento",h.emergency?"Situação atípica":h.futureDate?"Data futura":"Padrão"],["Motivo",h.emergencyReason],
      ["Solicitante",h.requesterName],["E-mail do solicitante",c.solicitante],["Registrado por",c.owner]
    ]))}
    ${!c.draft?"<p>O registro antigo não contém o formulário detalhado.</p>":""}
    ${section("Favorecido e dados bancários",fields([["Nome ou razão social",b.beneficiaryName||c.favorecido],["CPF / CNPJ",b.doc],["Chave Pix",b.pix],["Banco",b.bankName],["Agência",b.agency],["Conta bancária",b.account]]))}
    ${section("Itens e comprovantes",`<div class="proof">${expenses.length} ${expenses.length===1?"item":"itens"} · ${attachments.length} ${attachments.length===1?"anexo":"anexos"} ${zip}</div>${items}${files(null)}`)}
    ${expenses.length?section("Resumo financeiro",fields([...Array.from(totals,([k,v])=>[k,money(v)]),["Total bruto",money(expenses.reduce((a,e)=>a+Number(e.valueBRL),0))],["Total glosado",money(expenses.reduce((a,e)=>a+Number(e.glosa||0),0))],["Total solicitado",c.valor]])):""}
    ${section("Justificativa e observações",`<p>${esc(justification||"Sem observações.")}</p>`)}
    ${review ? "" : section("Aprovação e envio", fields([["Solicitante",approvals.requester],["DAF",approvals.daf],["Gestor",approvals.manager],["Decisão",c.status],["Responsável",c.decidedBy],["Data da decisão",stamp(c.decidedAt)],["Justificativa",c.reason],["E-mail ao solicitante",c.notified===c.status?"Aceito pelo serviço":"Pendente"],["BPO",c.dispatch?.bpo?.ok?"Envio aceito":c.bpoEligible?"Envio pendente":"Sem envio"],["Pendências",c.pending?.join("\n")]])+`<details><summary>Histórico do chamado</summary>${previous}<ol>${history}</ol></details>`)}
    </main>${review ? `<footer><div class="reviewNotice">A confirmação será enviada para <strong>${esc(c.solicitante)}</strong>.</div>
      <button class="btn ghost" data-back>Voltar e editar</button>
      <button class="btn primary" data-submit>Confirmar envio</button></footer>` : canDecide && c.status==="Aprovado" ? '<footer><span role="status"></span><button class="btn ghost" data-decide="Recusado">Recusar pelo BPO</button></footer>' : canDecide?'<footer><span role="status"></span><button class="btn ghost" data-decide="Recusado">Recusar</button><button class="btn primary" data-decide="Aprovado">Aprovar</button></footer>':""}`;
  document.body.append(box);
  const urls=[];
  box.onclose=()=>{urls.forEach(url=>URL.revokeObjectURL(url));box.remove()};
  box.querySelector("header button").onclick=()=>box.close();
  for(const btn of box.querySelectorAll("[data-proof]")) btn.onclick=()=>{
    if(btn.nextElementSibling){
      const view=btn.nextElementSibling;
      view.hidden=!view.hidden;
      btn.textContent=view.hidden?"Visualizar":"Ocultar";
      return;
    }
    const a=attachments[btn.dataset.proof];
    const type=({pdf:"application/pdf",jpg:"image/jpeg",jpeg:"image/jpeg",png:"image/png",xml:"text/plain"})[a.name.split(".").pop().toLowerCase()];
    const view=document.createElement("div");
    view.className="proofView";
    try {
      const bytes=Uint8Array.from(atob(a.dataUrl.split(",")[1]),x=>x.charCodeAt(0));
      const url=URL.createObjectURL(new Blob([bytes],{type:type||"application/octet-stream"}));
      urls.push(url);
      const link=document.createElement("a");
      link.download=a.name;link.href=url;link.textContent="Baixar arquivo original";
      view.append(link);
      if(type==="text/plain"){
        const pre=document.createElement("pre");pre.textContent=new TextDecoder().decode(bytes);view.append(pre);
      }else if(type){
        const preview=document.createElement(type==="application/pdf"?"iframe":"img");
        preview.title=a.name;preview.src=url;view.append(preview);
      }
    }catch{view.textContent="Não foi possível abrir o arquivo. Consulte o ZIP no Drive."}
    btn.after(view);btn.textContent="Ocultar";
  };
  for(const button of box.querySelectorAll("[data-decide]")) button.onclick=async()=>{
    const status=box.querySelector('[role="status"]');
    const lock=busy=>box.querySelectorAll("footer button").forEach(x=>x.disabled=busy);
    lock(true);status.textContent="Processando…";
    try{if(await decide(button.dataset.decide))box.close();status.textContent=""}
    catch(e){status.textContent=e.message}
    finally{lock(false)}
  };
  box.showModal();
  if (review) return new Promise(resolve => {
    box.querySelector("[data-back]").onclick = () => box.close();
    box.querySelector("[data-submit]").onclick = () => box.close("send");
    box.addEventListener("close", () => resolve(box.returnValue === "send"), {once:true});
  });
}

function refusalReason(c) {
  const box = document.createElement("dialog");
  box.className = "refusal";
  box.setAttribute("aria-labelledby","refusalTitle");
  box.innerHTML = `<form>
    <h2 id="refusalTitle">Recusar chamado ${esc(c.numero)}</h2>
    ${c.status==="Aprovado"?"<p>Este chamado já foi aprovado. A recusa ficará registrada como <strong>Recusado pelo BPO</strong>.</p>":""}
    <p>O motivo será enviado para <strong>${esc(c.solicitante)}</strong> e ficará no histórico do chamado.</p>
    <label for="refusalNote">Motivo da recusa *</label>
    <textarea id="refusalNote" required rows="5" autofocus placeholder="Explique o que precisa ser corrigido para reenviar a solicitação."></textarea>
    <div class="actions"><button type="button" class="btn ghost">Voltar</button>
    <button type="submit" class="btn danger">Recusar e notificar solicitante</button></div></form>`;
  const input = box.querySelector("textarea");
  input.oninput = () => input.setCustomValidity("");
  box.querySelector("button").onclick = () => box.close();
  box.querySelector("form").onsubmit = e => {
    e.preventDefault();
    if (!input.value.trim()) {
      input.setCustomValidity("Informe o motivo da recusa.");
      return input.reportValidity();
    }
    box.close("refuse");
  };
  document.body.append(box);
  box.showModal();
  return new Promise(resolve => {
    box.onclose = () => {
      box.remove();
      resolve(box.returnValue === "refuse" ? input.value.trim() : null);
    };
  });
}

function confirmApproval(c) {
  const box = document.createElement("dialog");
  box.className = "approval";
  box.setAttribute("aria-labelledby","approvalTitle");
  const active = state.config?.bpo?.enabled;
  const header=c.draft?.header;
  const payment=header?.paymentDateBR || (c.pay || header?.paymentDateISO)?.split("-").reverse().join("/");
  const message = active === false ? "Envio desativado. O BPO não receberá o ZIP."
    : active === true ? "Receberá o ZIP com os documentos do chamado."
    : "Receberá o ZIP se o envio estiver habilitado nas configurações.";
  box.innerHTML = `<form method="dialog">
    <small>${c.kind==="pagamento"?"Pagamento de prestador":"Reembolso de despesas"}</small>
    <h2 id="approvalTitle">Aprovar chamado ${esc(c.numero)}?</h2>
    <section><strong>${esc(c.valor)}</strong><div>${esc(c.projeto)}</div>
      Conta ${esc(c.conta)}${payment?" · Pagamento em "+esc(payment):""}</section>
    <h3>Quem será avisado?</h3>
    <p><b>Solicitante</b> · ${esc(c.requesterName || c.draft?.header?.requesterName)}<br>
      A confirmação será enviada para ${esc(c.solicitante)}.</p>
    <p><b>BPO</b><br>${message}</p>
    <div class="actions"><button class="btn ghost" value="back" autofocus>Voltar</button>
    <button class="btn" value="approve">Confirmar aprovação</button></div></form>`;
  document.body.append(box);
  box.showModal();
  return new Promise(resolve => {
    box.onclose = () => {
      box.remove();
      resolve(box.returnValue === "approve");
    };
  });
}

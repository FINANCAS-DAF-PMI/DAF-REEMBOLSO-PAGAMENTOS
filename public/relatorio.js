// Medidas em milímetros. A área útil vai de 12 a 198 mm no A4.
async function buildCleanReportPdfBlob() {
  updateReport();
  const doc = new window.jspdf.jsPDF({unit:"mm",format:"a4",compress:true});
  const purple = "#492485", ink = "#252338";
  const h = collectHeader(), b = collectBank(), t = calculateTotals();
  let y = 0;
  function font(size, bold=false, color=ink) {
    doc.setFont("helvetica",bold?"bold":"normal").setFontSize(size).setTextColor(color);
  }
  function page() {
    if (y) doc.addPage();
    doc.setFillColor("#ffffff").rect(0,0,210,297,"F");
    doc.addImage(LOGO_DATA,"PNG",12,10,33,10);
    font(15,true,purple);
    doc.text("Relatório de despesas",51,15);
    font(9);
    doc.text("Solicitação de reembolso",51,20);
    doc.text("Emissão  "+isoToBR(todayISO()),198,15,{align:"right"});
    font(8,true,purple);
    doc.text("Total  "+formatBRL(t.aprovado),198,20,{align:"right"});
    y=26;
  }
  function table(title,widths,rows,head=[],money=[],labels=[]) {
    if (!rows.length) rows=[["Sem registros"]];
    const start = () => {
      doc.setFillColor(purple).rect(12,y,186,7,"F");
      font(10,true,"#ffffff");
      doc.text(title,14,y+5);
      y+=7;
      if (head.length) {
        font(8,true,purple);
        let x=12;
        head.forEach((v,i)=>{
          const right=money.includes(i);
          doc.text(v,right?x+widths[i]-2:x+2,y+5,{align:right?"right":"left"});
          x+=widths[i];
        });
        y+=7;
      }
    };
    let first=true;
    rows.forEach((row,index)=>{
      const cells=row.map((v,i)=>{
        font(8.5,labels.includes(i));
        return doc.splitTextToSize(String(v || "–").replace(/\u00a0/g," "),widths[i]-5);
      });
      let remaining=Math.max(...cells.map(c=>c.length));
      const band=head.length?14:7;
      if (y+(first?band:0)+Math.min(remaining*4+3,254-band)>280) {page();first=true;}
      if(first) {start(); first=false;}
      while(remaining>0){
        const n=Math.min(remaining, Math.floor((280-y-3)/4));
        if(n<1) {page();start();continue;}
        if(index%2===0) doc.setFillColor("#f4f2fa").rect(12,y,186,n*4+3,"F");
        let x=12;
        cells.forEach((lines,i)=>{
          const right=money.includes(i), label=labels.includes(i);
          font(8.5,label,label?purple:ink);
          lines.splice(0,n).forEach((line,j)=>{
            doc.text(line,right?x+widths[i]-2:x+2,y+4.5+j*4,{align:right?"right":"left"});
          });
          x+=widths[i];
        });
        remaining-=n;
        y+=n*4+3;
      }
    });
    y+=3;
  }
  page();
  table("Identificação do projeto",[28,65,29,64],[
    ["Solicitante",h.requesterName,"E-mail",qs("requestEmail").value],
    ["Projeto",h.project,"Tag",h.tag],
    ["Diretoria",h.dir,"Conta",qs("projectAccount").value],
    ["C. de custo",h.cc,"C. de receita",h.revenueCenter],
    ["Solicitação",h.requestDateBR,"Pagamento",h.paymentDateBR]
  ],[],[],[0,2]);
  table("Dados bancários para reembolso",[28,65,29,64],[
    ["Beneficiário",b.beneficiaryName,"CPF/CNPJ",b.doc],
    ["Banco",b.bankName,"Agência",b.agency],
    ["Conta",b.account,"Chave Pix",b.pix]
  ],[],[],[0,2]);
  table("1. Despesas",[11,22,52,32,23,22,24],expenses.map((e,i)=>[
    i+1,isoToBR(e.date)||e.date,e.description+"\n"+e.classification,e.supplier,
    ...[e.valueBRL,e.glosa,e.approved].map(v=>formatBRL(v))
  ]),["Item","Data","Descrição / categoria","Fornecedor","Valor","Glosa","Solicitado"],[4,5,6]);
  table("Resumo financeiro",[42,51,42,51],[
    ["Alimentação",formatBRL(t["Alimentação"]),"Transporte",formatBRL(t.Transporte)],
    ["Material",formatBRL(t.Material),"Outras despesas",formatBRL(t["Outras despesas"])],
    ["Total bruto",formatBRL(t.bruto),"Total glosado",formatBRL(t.glosado)],
    ["Total solicitado",formatBRL(t.aprovado)]
  ],[],[1,3],[0,2]);
  table("2. Justificativa das despesas",[186],[[qs("justification").value]]);
  table("3. Comprovantes e anexos",[12,33,62,48,31],attachments.map((a,i)=>[
    i+1,getAttachmentCategory(a),a.name,expenses.find(e=>e.id===a.expenseId)?.description||"Complementar",a.type
  ]),["Nº","Categoria","Arquivo","Despesa","Tipo"]);
  const count=doc.getNumberOfPages();
  for(let i=1;i<=count;i++){
    doc.setPage(i);
    font(8,false,purple);
    doc.setDrawColor("#d5cfe6").line(12,284,198,284);
    doc.text("PMI-MG   |   Diretoria de Administração e Finanças",12,289);
    doc.text("Página "+i+" de "+count,198,289,{align:"right"});
  }
  return doc.output("blob");
}

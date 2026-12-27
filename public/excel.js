// Planilha OOXML gerada no navegador com os mesmos registros visíveis no controle.
async function exportCallsExcel(button) {
  button.disabled = true;
  try {
    const blob = await callsWorkbook(filteredCalls());
    const link = document.createElement("a");
    link.download = "Controle de despesas e pagamentos.xlsx";
    link.href = URL.createObjectURL(blob);
    link.click();
    setTimeout(()=>URL.revokeObjectURL(link.href),30000);
  } catch {
    alert("Não foi possível gerar o Excel. Verifique a conexão e tente novamente.");
  } finally { button.disabled = false; }
}

async function callsWorkbook(calls) {
  const columns = [
    ["numero","Chamado",20],["kind","Tipo",21],["status","Situação",18],
    ["data","Solicitação",16],["pay","Pagamento",16],["valor","Valor (R$)",21],
    ["conta","Conta",12],["projeto","Projeto",38],["tag","Tag do projeto",19],
    ["diretoria","Diretoria",24],["favorecido","Favorecido",32],
    ["requesterName","Solicitante",30],["solicitante","E-mail do solicitante",40],
    ["tech","Processamento",26],["decidedBy","Decidido por",34],
    ["decidedAt","Data da decisão",30],["reason","Justificativa",48],["origin","Chamado anterior",23]
  ];
  const zip=new JSZip();
  const main="http://schemas.openxmlformats.org/spreadsheetml/2006/main";
  const rel="http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  const pkg="http://schemas.openxmlformats.org/package/2006";
  const type="application/vnd.openxmlformats-officedocument.spreadsheetml.";
  zip.file("[Content_Types].xml",`<Types xmlns="${pkg}/content-types">
    <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
    <Default Extension="xml" ContentType="application/xml"/>
    <Override PartName="/xl/workbook.xml" ContentType="${type}sheet.main+xml"/>
    <Override PartName="/xl/styles.xml" ContentType="${type}styles+xml"/>
    <Override PartName="/xl/worksheets/sheet1.xml" ContentType="${type}worksheet+xml"/></Types>`);
  const links=entries=>`<Relationships xmlns="${pkg}/relationships">${entries.map(([kind,path],i)=>
    `<Relationship Id="rId${i+1}" Type="${rel}/${kind}" Target="${path}"/>`).join("")}</Relationships>`;
  zip.file("_rels/.rels",links([["officeDocument","xl/workbook.xml"]]));
  zip.file("xl/_rels/workbook.xml.rels",links([["worksheet","worksheets/sheet1.xml"],["styles","styles.xml"]]));
  zip.file("xl/workbook.xml",`<workbook xmlns="${main}" xmlns:r="${rel}"><sheets><sheet name="Controle" sheetId="1" r:id="rId1"/></sheets></workbook>`);
  zip.file("xl/styles.xml",`<styleSheet xmlns="${main}">
    <numFmts count="2"><numFmt numFmtId="164" formatCode="dd/mm/yyyy"/><numFmt numFmtId="165" formatCode="&quot;R$&quot; #,##0.00"/></numFmts>
    <fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><color rgb="FFFFFFFF"/><sz val="11"/><name val="Calibri"/></font></fonts>
    <fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF48278B"/></patternFill></fill></fills>
    <borders count="1"><border/></borders>
    <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
    <cellXfs count="4"><xf xfId="0"/><xf xfId="0" fontId="1" fillId="2" applyFill="1" applyFont="1"/>
    <xf xfId="0" numFmtId="164" applyNumberFormat="1"/><xf xfId="0" numFmtId="165" applyNumberFormat="1"/></cellXfs>
    <cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`);
  const letter=i=>String.fromCharCode(65+i);
  function cell(ref,key,value) {
    if(key==="kind") value=({pagamento:"Prestador",reembolso:"Reembolso"})[value]||value;
    if(key==="valor" && value!=null) {
      const raw=String(value).replace(/[R$\s]/g,"");
      const amount=Number(raw.includes(",")?raw.replace(/\./g,"").replace(",","."):raw);
      if(raw && Number.isFinite(amount)) return `<c r="${ref}" s="3"><v>${amount}</v></c>`;
    }
    if(["data","pay"].includes(key) && /^\d{4}-\d\d-\d\d$/.test(value) && Number.isFinite(Date.parse(value)))
      return `<c r="${ref}" s="2"><v>${Date.parse(value)/86400000+25569}</v></c>`;
    const text=String(value??"").replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g,"")
      .replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;");
    return `<c r="${ref}" s="${key?0:1}" t="inlineStr"><is><t xml:space="preserve">${text}</t></is></c>`;
  }
  const rows=[null,...calls].map((record,i)=>`<row r="${i+1}"${i?'':' ht="24" customHeight="1"'}>${
    columns.map(([key,name],j)=>cell(letter(j)+(i+1),i?key:null,i?record[key]:name)).join("")}</row>`);
  zip.file("xl/worksheets/sheet1.xml",`<worksheet xmlns="${main}">
    <sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>
    <cols>${columns.map(([, ,width],i)=>`<col min="${i+1}" max="${i+1}" width="${width}" customWidth="1"/>`).join("")}</cols>
    <sheetData>${rows.join("")}</sheetData><autoFilter ref="A1:${letter(columns.length-1)}${rows.length}"/></worksheet>`);
  return zip.generateAsync({type:"blob",compression:"DEFLATE",mimeType:type+"sheet"});
}

// Datas civis ISO. O último dia é inclusivo, mesmo em fevereiro e na virada do ano.
function validarPrazo(kind, item, today, day = 2) {
  if (kind === "pagamento" && item.classification !== "Nota Fiscal") return "";
  const date = item.date;
  const label = kind === "pagamento" ? "de emissão da nota fiscal" : "da despesa";
  const parsed = new Date(date+"T00:00:00Z");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(parsed.getTime()) ||
      parsed.toISOString().slice(0,10) !== date)
    return "Informe uma data válida "+label+".";
  if (date > today) return "A data "+label+" não pode ser futura.";
  const year = parsed.getUTCFullYear(), month = parsed.getUTCMonth()+1;
  const last = new Date(Date.UTC(year,month+1,0)).getUTCDate();
  const limit = new Date(Date.UTC(year,month,Math.min(day,last))).toISOString().slice(0,10);
  return today > limit ? "Prazo de envio encerrado em "+limit.split("-").reverse().join("/")+"." : "";
}
if (typeof module !== "undefined") module.exports = validarPrazo;

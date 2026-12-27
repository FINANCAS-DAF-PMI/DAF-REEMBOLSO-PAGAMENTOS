// O número só existe após a confirmação da criação pelo servidor.
function nomeDAF(c, ext = "") {
  const parte = (v) =>
    String(v ?? "")
      .normalize("NFC")
      .replace(/[<>:"/\\|?*\x00-\x1f]/g, "_")
      .replace(/\s+/g, " ")
      .trim()
      .replace(/[. ]+$/, "")
      .slice(0, 110);
  const fields = [
    c.numero,
    c.tag,
    String(c.data).split("-").reverse().join("-"),
    c.valor,
  ];
  const suffix = ["Cancelado", "Recusado", "Recusado pelo BPO"].includes(c.status)
    ? " - CANCELADO"
    : "";
  return fields.map(parte).join(" - ") + suffix + (ext ? "." + parte(ext) : "");
}
if (typeof module !== "undefined") module.exports = nomeDAF;

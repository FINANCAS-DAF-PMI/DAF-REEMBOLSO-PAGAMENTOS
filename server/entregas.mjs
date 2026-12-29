import { randomUUID } from "node:crypto";
import { processCall } from "./mensagens.mjs";

// A gravação da decisão inclui o trabalho pendente. Só o resultado volta
// à fila de escrita, sem manter o servidor ocupado enquanto o Google responde.
export function deliveries(store, google, enqueue, publish) {
  const active = new Set(), stalled = new Set();
  let chain = Promise.resolve();

  function start(state, call) {
    const { id, deliveryId, status } = call;
    if (!deliveryId || active.has(id)) return;
    active.add(id);
    stalled.delete(deliveryId);
    const context = { config: state.config, users: state.users, budget: state.budget };
    const copy = { ...call, file: { ...call.file }, dispatch: { ...call.dispatch } };
    const actor = call.decidedBy || call.owner;
    const events = [];
    const record = async (action, c, details) => {
      events.push({id:randomUUID(), at:new Date().toISOString(), numero:c.numero,
        user:actor, action, details});
    };
    async function commit() {
      const { state: latest, sha } = await store.read({forUpdate:true});
      const current = latest.calls.find(x => x.id === id);
      if (current?.deliveryId !== deliveryId || current.status !== status) return;
      for (const field of ["file","individualFolder","dispatch","notified","pending","tech","conta"])
        if (Object.hasOwn(copy,field)) current[field] = copy[field];
      delete current.deliveryId;
      latest.events.push(...events);
      latest.revision++;
      await store.write(latest, sha);
      publish(latest);
    }
    async function deliver() {
      try {
        await processCall(context, copy, record, google);
      } catch {
        copy.tech = "Confirmação pendente";
        copy.pending = ["Confira os documentos e retome a notificação."];
        await record("Processamento interrompido", copy, {});
      }
      // Em conflito, repita apenas a gravação, nunca os envios já feitos.
      for (let attempt = 0; attempt < 3; attempt++) {
        try { await enqueue(commit); return; }
        catch { if (attempt < 2) await new Promise(resolve=>setTimeout(resolve,1000*(attempt+1))); }
      }
      stalled.add(deliveryId);
      console.error("Confirmação de comunicação pendente de gravação");
    }
    chain = chain.then(deliver).finally(()=>active.delete(id));
  }
  return { start, active, stalled };
}

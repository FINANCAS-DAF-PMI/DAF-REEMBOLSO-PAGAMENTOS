import { deliveries } from "./entregas.mjs";
import { validarPacote } from "./pacote.mjs";
import { message, processCall } from "./mensagens.mjs";
import nomeDAF from "../public/nomes.js";
import {
  randomBytes,
  randomUUID,
  createHash,
  scrypt,
  timingSafeEqual,
} from "node:crypto";
import { promisify } from "node:util";
import {
  check,
  admin,
  approver,
  bpoRefusal,
  refused,
  visible,
  budget,
  canViewBudget,
  email,
  register,
  routes,
  splitEmailGroups,
  allowed,
  calendar,
} from "./rules.mjs";
export async function password(value, salt = randomBytes(16).toString("hex")) {
  check(
    typeof value === "string" && value.length >= 8 && value.length <= 256,
    "Senha de 8 a 256 caracteres",
  );
  return (
    salt +
    ":" +
    (
      await promisify(scrypt)(value, salt, 64, {
        N: 131072,
        maxmem: 256 * 1024 * 1024,
      })
    ).toString("hex")
  );
}
function payDate(c) {
  const h = c.draft?.header || {};
  return (
    h.paymentDateISO || h.paymentDateBR?.split("/").reverse().join("-") || ""
  );
}
const clean = ({ hash, ...row }) => row;
// A atualização da tela nunca lê o GitHub nem inclui rascunhos ou arquivos.
function summaries(s) {
    const accountFor = c => c.conta || c.contaRelatorio ||
      s.budget.find(b => b.tag === c.tag)?.conta || "Não definida";
    const alreadyRedone = new Set(s.calls.map(x => x.origin).filter(Boolean));
    return s.calls
      .filter((x) => !x.removed)
      .map(({ draft, archive, legacy, ...x }) => {
        // A trava local anterior deixou avisos sem ação disponível. Preserve o histórico.
        if (
          x.status === "Aprovado" &&
          x.bpoEligible === undefined &&
          x.pending?.includes("BPO: BPO desativado nesta versão local.")
        ) {
          x.pending = x.pending.filter(
            (v) => v !== "BPO: BPO desativado nesta versão local.",
          );
          if (!x.pending.length && x.notified === x.status)
            x.tech = "Notificação de aprovação aceita";
        }
        return { ...x, canRedo: refused(x.status) && x.tech!=="Legado" && !x.origin && !alreadyRedone.has(x.numero),
          requesterName: draft?.header?.requesterName, conta: accountFor(x), pay: payDate({ draft }) };
      });
}

function visibleCalls(snapshot,u) {
  return snapshot.calls.filter(c=>visible(c,u)).map(c=>({
    ...c, ...(snapshot.stalled.has(c.deliveryId) ? {retryDelivery:true} : {}), canRedo:c.canRedo && allowed(u,c.kind)
  }));
}
export function service(store, google, initialState) {
  let snapshot, redoDrafts;
  const enqueue = fn => {
    const task = queue.then(fn);
    queue = task.catch(() => {});
    return task;
  };
  const delivery = deliveries(store, google, enqueue, publish);
  function publish(s) {
    redoDrafts = new Map(s.calls.filter(c => !c.removed && refused(c.status) && !c.origin)
      .map(c => [c.id,c.draft]));
    snapshot = { stalled:delivery.stalled, revision:s.revision, users:structuredClone(s.users), calls:structuredClone(summaries(s)) };
  }
  async function sync(p,token) {
    const session=sessions.get(token);
    check(session?.expires > Date.now(), "Sessão expirada");
    const u=snapshot.users.find(x=>x.email===session.user);
    check(u?.active && u.hash===session.hash, "Sessão inválida");
    if (p.action === "redo") {
      const c = snapshot.calls.find(x => x.id === p.id);
      check(c?.canRedo && visible(c,u) && allowed(u,c.kind) && redoDrafts.has(c.id),
        "Chamado indisponível para refazer. Atualize o controle.");
      let draft = structuredClone(redoDrafts.get(c.id));
      if (!canViewBudget(u) && draft) {
        delete draft.budgetBase;
        if (draft.header) delete draft.header.budgetInfo;
      }
      return {result:{id:c.id,numero:c.numero,kind:c.kind,solicitante:c.solicitante,draft}};
    }
    if (p.since === snapshot.revision) return {revision:snapshot.revision};
    return {revision:snapshot.revision,calls:visibleCalls(snapshot,u)};
  }
  const sessions = new Map(),
    attempts = new Map();
  let queue = Promise.resolve();
  if (initialState) {
    publish(initialState);
    for (const c of initialState.calls) if (!c.removed && c.file && c.deliveryId) delivery.start(initialState,c);
  }
  async function run(p, token) {
    const { action: a, id } = p;
    const session = sessions.get(token);
    if (a === "logout") {
      sessions.delete(token);
      return {};
    }
    const login = ["login", "password"].includes(a);
    for (const [key, sess] of sessions)
      if (sess.expires <= Date.now()) sessions.delete(key);
    if (!login) check(session?.expires > Date.now(), "Sessão expirada");
    const { state: s, sha } = await store.read({ forUpdate: a === "decision" });
    s.config = splitEmailGroups(s.config);
    publish(s);
    const accountFor = c => c.conta || c.contaRelatorio ||
      s.budget.find(b => b.tag === c.tag)?.conta || "Não definida";
    let version = sha;
    const user = login ? String(p.user).trim().toLowerCase() : session.user;
    const u = s.users.find((x) => x.email === user);
    async function save(action, c, details) {
      s.events.push({
        id: randomUUID(),
        numero: c?.numero,
        at: new Date().toISOString(),
        user,
        action,
        details,
      });
      s.revision++;
      version = await store.write(s, version);
      publish(s);
    }
    if (login) {
      const now = Date.now();
      const maxFailures = 6, lockMs = 30_000, windowMs = 5 * 60_000;
      for (const [key, times] of attempts) {
        const ttl = times.length >= maxFailures ? lockMs : windowMs;
        if (now - times.at(-1) >= ttl) attempts.delete(key);
      }
      check(user.length < 255);
      const previous = attempts.get(user) || [];
      if (previous.length >= maxFailures) {
        const seconds = Math.ceil((previous.at(-1) + lockMs - now) / 1000);
        check(false, "Tente novamente em " + seconds + (seconds === 1 ? " segundo." : " segundos."));
      }
      const recent = previous.filter(t => now - t < windowMs);
      attempts.set(user, [...recent, now]);
      check(
        u?.active &&
          u.hash &&
          timingSafeEqual(
            Buffer.from(u.hash),
            Buffer.from(await password(p.password, u.hash.split(":")[0])),
          ),
        "Credenciais inválidas ou acesso inativo",
      );
      attempts.delete(user);
      if (a === "password") {
        check(p.next !== p.password, "Escolha uma senha diferente da atual.");
        check(p.next !== "12345678", "Escolha uma senha menos previsível.");
        u.hash = await password(p.next);
        delete u.mustChangePassword;
        await save("Senha alterada");
        return {};
      }
      if (u.mustChangePassword) return {result:{mustChangePassword:true}};
      token = randomBytes(32).toString("hex");
      sessions.set(token, {
        user,
        expires: Date.now() + 3600000,
        hash: u.hash,
      });
    } else check(u?.active && u.hash === session.hash, "Sessão inválida");
    const c = s.calls.find((x) => !x.removed && x.id === id && visible(x, u));
    let result;
    if (c?.deliveryId && ["decision","notify","send","drive"].includes(a)) {
      if (a === "notify" && delivery.stalled.has(c.deliveryId) && (approver(u) || c.owner === user)) {
        delivery.start(s,c);
        return {update:{revision:s.revision,calls:visibleCalls(snapshot,u)}};
      }
      check(false,"Comunicação em andamento. Aguarde a atualização do chamado.");
    }
    const background = p.background === true && ["decision","drive"].includes(a);
    if (["users", "budget", "config", "migrate"].includes(a))
      check(
        p.revision === s.revision,
        "Dados atualizados em outra sessão. Reabra antes de salvar.",
      );
    switch (a) {
      case "login":
      case "read":
        break;
      case "users": {
        check(u.canManageUsers);
        const rows = [];
        for (const r of p.rows) {
          const name = r.email.toLowerCase(),
            dir = r.role === "DIRETORIA";
          check(
            (dir
              ? name === "dir:" + r.defaultDiretoria.toLowerCase() &&
                /^[\p{L} &.–-]+$/u.test(r.defaultDiretoria)
              : email(name)) && !rows.some((x) => x.email === name),
            "Login inválido ou repetido",
          );
          const prev = s.users.find((x) => x.email === name);
          check(
            typeof r.defaultDiretoria === "string" &&
              r.defaultDiretoria.length > 0,
            "Informe a diretoria",
          );
          const next = {
            ...((prev?.mustChangePassword || p.target === name) ? {mustChangePassword:true} : {}),
            email: name,
            defaultDiretoria: r.defaultDiretoria,
            role: r.role,
            active: !!r.active,
            canReembolso: !!r.canReembolso,
            canPagamento: !!r.canPagamento,
            canManageUsers: !dir && !!r.canManageUsers,
            canEditBudget: !dir && !!r.canEditBudget,
            canApproveCalls: !dir && !!r.canApproveCalls,
            hash: p.target === name ? await password(p.secret) : prev?.hash,
          };
          check(
            [
              "DIRETORIA",
              "DAF_ADMIN",
              "APROVADORES",
              "BPO",
              "VOLUNTARIO",
            ].includes(r.role) &&
              (!next.active || next.hash),
            "Cadastre uma senha antes de ativar",
          );
          if (
            !admin(u) &&
            [prev, next].some((x) => x && (admin(x) || x.canManageUsers))
          )
            check(
              prev &&
                JSON.stringify(clean(prev)) === JSON.stringify(clean(next)) &&
                p.target !== name,
            );
          rows.push(next);
        }
        check(
          rows.some((x) => x.email === user && x.active && x.canManageUsers) &&
            rows.some((x) => admin(x) && x.active && x.canManageUsers),
          "Preserve o administrador",
        );
        if (!admin(u))
          check(
            s.users.every(
              (x) =>
                !(admin(x) || x.canManageUsers) ||
                rows.some((y) => y.email === x.email),
            ),
          );
        const before = s.users.map(clean);
        s.users = rows;
        await save("Usuários", null, {
          target: p.target,
          before,
          after: rows.map(clean),
        });
        break;
      }
      case "budget":
      case "migrate": {
        check(admin(u));
        const accounts = new Map(s.budget.map(b => [b.tag, b.conta || ""]));
        const incoming = p.rows.map(row => ({
          ...row,
          conta: row.conta || (accounts.get(row.tag) ?? "C1"),
        }));
        const rows = a === "budget" ? incoming : [...s.budget, ...incoming];
        check(rows.every(r => ["", "C1", "C2"].includes(r.conta ?? "")),
          "Conta inválida. Selecione C1 ou C2 na orçamentação.");
        check(
          rows.every(
            (x, i) =>
              x.tag &&
              x.nome &&
              x.diretoria &&
              rows.findIndex((y) => y.tag === x.tag) === i,
          ),
          "Projeto incompleto ou TAG duplicada",
        );
        if (a === "migrate") {
          check(u.canManageUsers);
          for (const x of p.users) {
            check(
              email(x.email) &&
                !s.users.some((y) => y.email === x.email.toLowerCase()),
              "Usuário inválido ou duplicado",
            );
            s.users.push({
              email: x.email.toLowerCase(),
              role: x.role,
              defaultDiretoria: x.defaultDiretoria,
              active: false,
            });
          }
          for (const x of p.calls) {
            check(
              /^[A-Z0-9-]+$/.test(x.numero) &&
                !s.calls.some((y) => y.numero === x.numero),
              "Número inválido ou duplicado",
            );
            s.calls.push({
              id: randomUUID(),
              numero: x.numero,
              kind: x.kind,
              status: x.status,
              projeto: x.projeto,
              tag: x.tag,
              diretoria: x.diretoria,
              valor: x.valor,
              data: x.data,
              tech: "Legado",
              legacy: x,
            });
          }
        }
        const previous = s.budget.map((r) => r.tag);
        s.budget = rows;
        await save(a, null, {
          count: rows.length,
          previous,
          tags: rows.map((r) => r.tag),
        });
        break;
      }
      case "config":
      case "probe":
      case "test": {
        check(admin(u));
        const folder = p.config.folder;
        check(/^[\w-]{10,}$/.test(folder), "Pasta inválida");
        if (a === "test")
          result = await google("dispatch", {
            key: randomUUID(),
            type: "probe",
            destination: { to: [user], cc: [], bcc: [] },
            ...message(
              "DAF | Verificação de conexão",
              "Conexão com o Gmail verificada.",
            ),
          });
        else if (a === "probe" || folder !== s.config.folder)
          result = await google("probe", { folder });
        const before = s.config;
        if (a === "config") {
          check(
            p.config.bpo && !p.config.internal,
            "Atualize a página para usar os três grupos de e-mail.",
          );
          const bpo = routes(p.config.bpo);
          bpo.enabled = p.config.bpo.enabled === true;
          if (bpo.enabled)
            check(
              bpo.to.some(
                (addr) =>
                  !bpo.disabled.includes(addr) &&
                  !s.users.some((x) => x.email === addr && !x.active),
              ),
              "Informe um destinatário ativo em Para do BPO antes de habilitar o envio.",
            );
          const deadlineDay = p.config.deadlineDay ?? before.deadlineDay ?? 2;
          check(Number.isInteger(deadlineDay) && deadlineDay >= 1 && deadlineDay <= 31,
            "Informe um dia de envio entre 1 e 31.");
          const manualUrl = String(p.config.manualUrl ?? before.manualUrl ?? "").trim();
          if (manualUrl) {
            let url;
            try { url = new URL(manualUrl); } catch {}
            check(url?.protocol === "https:" && !url.username && !url.password,
              "Informe um link válido do manual começando com https://");
          }
          s.config = {
            deadlineDay, manualUrl,
            folder,
            link: !!p.config.link,
            bpo,
            pagamento: routes({ ...p.config.pagamento, bcc: [] }),
            reembolso: routes({ ...p.config.reembolso, bcc: [] }),
          };
        }
        await save(a, null, { before, after: s.config });
        break;
      }
      case "draft":
      case "load": {
        check(allowed(u, p.kind));
        const key = user + "|" + p.kind;
        if (a === "draft") {
          s.draftRevisions ??= {};
          check(Number.isInteger(p.revision) && p.revision <= s.revision &&
            p.revision >= (s.draftRevisions[key] ?? 0),
            "Rascunho alterado em outra sessão. Reabra antes de salvar.");
          s.draftRevisions[key] = s.revision+1;
          s.drafts[key] = p.draft;
          await save(a);
        } else result = s.drafts[key];
        break;
      }
      case "create": {
        check(!s.calls.some((x) => x.id === id && x.removed));
        result = register(s, u, p);
        if (!c) {
          result.flowVersion = 2;
          await save("Criado", result, { origin: p.origin });
        }
        break;
      }
      case "detail":
        check(c);
        {
          const { archive, ...row } = c;
          row.conta = accountFor(c);
          const prior = new Map(s.calls.filter(x => !x.removed && visible(x,u)).map(x => [x.numero,x]));
          const visited = new Set([c.numero]);
          row.previousNumbers = [];
          let parent = prior.get(c.origin);
          while (parent && !visited.has(parent.numero)) {
            visited.add(parent.numero);
            row.previousNumbers.unshift(parent.numero);
            parent = prior.get(parent.origin);
          }
          row.history = s.events
            .filter((e) => e.numero === c.numero)
            .map(({ at, action, user }) => ({ at, action, user }));
          result = row;
        }
        break;
      case "drive": {
        check(
          c &&
            c.owner === user &&
            allowed(u, c.kind) &&
            c.status === "Pendente" &&
            c.draft,
        );
        if (!c.file && !c.archive) {
          check(
            typeof p.zip === "string" && p.zip.length > 28,
            "Gere novamente o ZIP do chamado.",
          );
          const bytes = Buffer.from(p.zip, "base64");
          check(
            bytes.readUInt32LE(0) === 0x04034b50 &&
              p.name === nomeDAF(c, "zip") &&
              p.name.endsWith(".zip"),
            "ZIP inválido",
          );
          check(
            bytes.length <= 30000000 &&
              (bytes.length <= 18000000 || s.config.link),
            "ZIP excede limite de envio",
          );
          validarPacote(c, bytes);
          c.validated = true;
          if (!c.archive)
            c.archive = {
              name: p.name,
              zip: p.zip,
              hash: createHash("sha256").update(bytes).digest("base64"),
            };
        }
        if (!c.file) {
          c.tech = "Processando";
          await save("Processando Drive", c);
          try {
            c.file = await google("drive", {
              ...c.archive,
              month: c.month,
              folder: c.folder,
            });
            check(
              c.file?.id &&
                c.file.name === c.archive.name &&
                c.file.hash === c.archive.hash,
              "Arquivo sem confirmação",
            );
            c.link = Buffer.byteLength(c.archive.zip, "base64") > 18000000;
            delete c.archive;
            c.tech = "Arquivo salvo";
          } catch (e) {
            delete c.file;
            c.tech = "Erro de armazenamento";
            await save(c.tech, c);
            throw e;
          }
          c.sent = true;
          c.pending = ["Comunicações aguardando processamento"];
          const draftKey = user + "|" + c.kind;
          const { requestEmail, origin, ...savedDraft } =
            s.drafts[draftKey] || {};
          if (JSON.stringify(savedDraft) === JSON.stringify(c.draft)) {
            delete s.drafts[draftKey];
            (s.draftRevisions ??= {})[draftKey] = s.revision+1;
          }
          if (background && c.flowVersion === 2) c.deliveryId = randomUUID();
          await save(c.tech, c, { id: c.file.id });
          if (c.deliveryId) {
            delivery.start(s,c);
            break;
          }
          if (c.flowVersion === 2) {
            try {
              await processCall(s, c, save, google);
            } catch {
              // O registro e o arquivo já estão confirmados. Releia o estado persistido antes de apresentar o resultado.
              return {
                ...(await run({ action: "read" }, token)),
                result: { pending: true },
              };
            }
          }
        }
        break;
      }
      case "remove":
        check(false, "Utilize Cancelar e informe o motivo.");
        break;
      case "decision":
      case "send":
      case "notify": {
        const bpo = a === "decision" && c?.status === "Aprovado" && refused(p.status);
        if (bpo) check(u.role === "BPO", "Somente o perfil BPO pode recusar um chamado aprovado.");
        const owner = c?.owner === user && allowed(u, c?.kind);
        check(c?.file && (owner || approver(u) || bpo));
        if (a === "decision") {
          check(!p.previousStatus || c.status === p.previousStatus,
            "A situação mudou. Confira o chamado antes de decidir.");
          const cancel = p.status === "Cancelado";
          check(bpo || ["Recusado", "Aprovado", "Cancelado"].includes(p.status));
          check(
            bpo ||
              (cancel &&
                ((owner && c.status === "Pendente") ||
                  (approver(u) &&
                    ["Pendente", "Aprovado"].includes(c.status)))) ||
              (approver(u) && c.status === "Pendente"),
          );
          if (cancel || refused(p.status))
            check(
              typeof p.reason === "string" && p.reason.trim(),
              "Justificativa obrigatória",
            );
          const prior = c.status;
          Object.assign(c, {
            status: bpo ? bpoRefusal : p.status,
            reason: p.reason,
            decidedBy: user,
            decidedAt: new Date().toISOString(),
            bpoEligible:
              p.status === "Aprovado" && s.config.bpo?.enabled === true,
            sent: true,
            pending: ["Processamento pendente"],
          });
          if (cancel && prior === "Aprovado" && (c.dispatch?.bpo?.ok || !c.flowVersion))
            c.bpoWarning =
              "Verifique o envio anterior e comunique o cancelamento ao BPO.";
          if (background) c.deliveryId = randomUUID();
          await save(c.status, c, {
            prior,
            reason: c.reason,
            warning: c.bpoWarning,
          });
          if (background) {
            delivery.start(s,c);
            break;
          }
        }
        c.sent = true;
        if (
          !c.flowVersion &&
          c.status === "Pendente" &&
          c.notified === "Pendente"
        )
          break;
        await processCall(s, c, save, google);
        break;
      }
      default:
        check(false);
    }
    if (background && a === "decision") {
      return {update:{revision:s.revision,calls:visibleCalls(snapshot,u)}};
    }
    const showBudget = canViewBudget(u);
    const projects = budget(s, u);
    if (!showBudget && result && ["create", "detail", "load"].includes(a)) {
      const draft = a === "load" ? result : result.draft;
      if (draft?.header) {
        const { budgetInfo, ...header } = draft.header;
        const { budgetBase, ...data } = draft;
        const safeDraft = { ...data, header };
        result = a === "load" ? safeDraft : { ...result, draft: safeDraft };
      }
      delete result.legacy;
    }
    if (showBudget && a === "detail" && result.draft?.header && !result.draft.header.budgetInfo) {
      const b = projects.find(x => x.tag === result.tag);
      if (b) result.draft = { ...result.draft, header: { ...result.draft.header,
        budgetInfo: `Receita: ${b.budgetReceita || "R$ 0,00"} | Custo: ${b.budgetCusto || "R$ 0,00"}` } };
    }
    const calls = visibleCalls(snapshot,u);
    return {
      flowVersion: 2,
      today: calendar(new Date()),
      deadlineDay: s.config.deadlineDay ?? 2,
      manualUrl: s.config.manualUrl || "",
      token: login ? token : undefined,
      result,
      me: clean(u),
      approver: approver(u),
      revision: s.revision,
      calls,
      canViewBudget: showBudget,
      budget: showBudget ? projects : projects.map(({nome, tag, diretoria, centroCusto, centroReceita, conta}) =>
        ({nome, tag, diretoria, centroCusto, centroReceita, conta})),
      users: u.canManageUsers ? s.users.map(clean) : [],
      config: admin(u) ? s.config : null,
      events: admin(u) ? s.events : [],
    };
  }
  return (...args) => {
    if (["sync","redo"].includes(args[0]?.action)) return sync(...args);
    return enqueue(() => run(...args));
  };
}

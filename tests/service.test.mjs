import { compose } from "../server/mensagens.mjs";
import nome from "../public/nomes.js";
import { zip } from "./zip.mjs";
import { footer } from "../server/mensagens.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID, randomBytes } from "node:crypto";
import { initial, register, routes, calendar } from "../server/rules.mjs";
import { service, password } from "../server/service.mjs";
import { seal, open } from "../server/storage.mjs";
const dir = "Diretoria de Administração & Finanças - DAF";
const admin = {
  email: "admin@example.org",
  defaultDiretoria: dir,
  role: "DAF_ADMIN",
  canEditBudget: true,
  active: true,
  canManageUsers: true,
  canPagamento: true,
  canReembolso: true,
};
const project = {
  conta: "C1",
  diretoria: dir,
  tag: "TESTE",
  nome: "Projeto",
  centroCusto: "CC",
};
const fixture = () => {
  const s = initial();
  s.config.reembolso = { to: [admin.email], cc: [], bcc: [] };
  s.config.pagamento = structuredClone(s.config.reembolso);
  return { ...s, budget: [project] };
};
const create = () => ({
  action: "create",
  id: randomUUID(),
  kind: "reembolso",
  body: "Teste",
  draft: {
    header: {
      tag: "TESTE",
      project: "Projeto",
      cc: "CC",
      dir: project.diretoria,
      requesterName: "Teste",
      requestDate: calendar(new Date()),
      paymentDateISO: calendar(new Date(Date.now() + 86400000)),
    },
    justification: "teste",
    bank: { pix: "teste", doc: "teste", beneficiaryName: "Exemplo" },
    expenses: [
      {
        id: 1,
        description: "Teste",
        supplier: "Teste",
        supplierDoc: "000",
        classification: "Transporte",
        date: calendar(new Date()),
        valueBRL: 10,
        approved: 10,
      },
    ],
    attachments: [
      { expenseId: 1, name: "a.png", dataUrl: "data:image/png;base64,AA==" },
    ],
  },
});
test("Dados da solicitação devem corresponder à orçamentação", () => {
  for (const field of ["dir", "cc", "tag", "revenueCenter"]) {
    const p = create();
    p.draft.header[field] = "Divergente";
    assert.throws(() => register(fixture(), admin, p), /Diretoria|Centro de custo|TAG/);
  }
});
test("Pagamento mínimo no dia seguinte, inclusive em situação atípica", () => {
  const now = new Date("2026-12-31T15:00Z");
  for (const kind of ["reembolso", "pagamento"]) {
    const p = create();
    p.kind = kind;
    p.draft.expenses[0].date="2026-12-31";
    Object.assign(p.draft.header, {
      requestDate: "2026-12-31", emergency: true, emergencyReason: "Urgência",
    });
    for (const day of ["2026-12-30", "2026-12-31", "2027-02-30"]) {
      p.draft.header.paymentDateISO = day;
      assert.throws(() => register(fixture(), admin, p, now), /um dia após/);
    }
    p.draft.header.paymentDateISO = "2027-01-01";
    const c = register(fixture(), admin, p, now);
    const label = kind === "pagamento" ? "Pagamento de prestador" : "Despesa reembolsável";
    assert.equal(c.emailSubject, ["CHAMADO PENDENTE", label, c.numero, c.projeto, c.valor].join(" - "));
    for (const type of ["requester", "approvers"])
      assert.equal(compose({...c, conta: "C2"}, type).subject, c.emailSubject);
  }
});
test("Calendário e sequência", () => {
  const s = fixture();
  for (const [date, kind, month] of [
    ["2026-01-15", "reembolso", "01_2026 - Reembolso"],
    ["2026-01-20", "pagamento", "01_2026 - Prestadores"],
    ["2026-04-05", "pagamento", "04_2026 - Prestadores"],
    ["2026-07-18", "reembolso", "07_2026 - Reembolso"],
    ["2027-01-01", "pagamento", "01_2027 - Prestadores"],
  ]) {
    const p = create();
    p.draft.header.requestDate = date;
    p.draft.expenses[0].date = date;
    const day = new Date(date + "T12:00Z");
    day.setUTCDate(day.getUTCDate() + ((4 - day.getUTCDay() + 7) % 7 || 7));
    p.draft.header.paymentDateISO = calendar(day);
    const c = register(s, admin, { ...p, kind }, new Date(date + "T12:00Z"));
    assert.equal(c.month, month);
  }
  assert.deepEqual(
    s.calls.map((c) => c.numero),
    [
      "DESPDAF26001",
      "PAGDAF26001",
      "PAGDAF26002",
      "DESPDAF26002",
      "PAGDAF27001",
    ],
  );
  assert.equal(calendar(new Date("2027-01-01T01:00Z")), "2026-12-31");
});
test("Cifra, integridade e destinatários", () => {
  const key = randomBytes(32),
    bytes = seal({ a: 1 }, key);
  assert.equal(open(bytes, key).a, 1);
  bytes[30] ^= 1;
  assert.throws(() => open(bytes, key));
  assert.deepEqual(
    routes({ to: ["A@example.org"], cc: ["a@example.org"], bcc: [] }).cc,
    [],
  );
  assert.throws(() => routes({ to: ["foo"], cc: [], bcc: [] }));
});
async function setup() {
  let s = fixture(),
    fail = "",
    sent = 0;
  const secret = randomUUID(),
    hash = await password(secret);
  s.config.bpo.to = ["bpo@example.org"];
  s.config.bpo.enabled = true;
  s.users = [
    { ...admin, hash },
    {
      ...admin,
      role: "DIRETORIA",
      email: "dir:" + dir.toLowerCase(),
      canEditBudget: false,
      canManageUsers: false,
      hash,
    },
    { ...admin, email: "disabled@example.org", active: false, hash },
  ];
  const run = service(
    {
      read: async () => ({ state: structuredClone(s), sha: s.revision }),
      write: async (state, v) => {
        if (fail === "github") throw Error("github");
        assert.equal(v, s.revision);
        s = structuredClone(state);
        return s.revision;
      },
    },
    async (a, p) => {
      if (a === fail) throw Error(a);
      if (a === "drive") return { id: "teste", name: p.name, hash: p.hash };
      if (a === "rename") return p;
      assert.equal(a, "dispatch");
      if (p.type !== "bpo") assert.ok(p.body.endsWith(footer) && p.htmlBody.includes(footer));
      else assert.match(p.body, /10. Solicitante: Teste/);
      assert.doesNotMatch(p.subject, /\[TESTE\]|homologa/i);
      if (p.type === "bpo") {
        assert.equal(p.destination.to[0], "bpo@example.org");
        assert.ok(p.approved && p.file.hash);
      }
      sent++;
      return "aceito";
    },
  );
  const login = (user = admin.email, p = secret) =>
    run({ action: "login", user, password: p });
  const { token } = await login();
  return {
    run,
    token,
    login,
    secret,
    state: () => s,
    fail: (x) => (fail = x),
    count: () => sent,
  };
}
test("Controle usa conta do BPO, do relatório ou da orçamentação para históricos", async () => {
  const { run, token, state } = await setup();
  const { id } = (await run(create(), token)).result;
  const read = async () => (await run({action: "read"}, token)).calls[0].conta;
  const call = state().calls[0];
  state().budget[0].conta = "C2";
  assert.equal(await read(), "C1");
  delete call.contaRelatorio;
  assert.equal(await read(), "C2");
  call.conta = "C1";
  assert.equal(await read(), "C1");
  assert.equal((await run({action: "detail", id}, token)).result.conta, "C1");
});
test("Conta padrão C1 para novos projetos e preservação da C2 na reimportação", async () => {
  const { run, token, state } = await setup();
  const save = rows => run({action: "budget", revision: state().revision, rows}, token);
  const { conta, ...row } = project;
  await save([{...row, conta: "C2"}, {...row, tag: "NOVO"}]);
  await save([row, {...row, tag: "NOVO", conta: ""}, {...row, tag: "OUTRO", conta: "C2"}]);
  assert.deepEqual(state().budget.map(r => r.conta), ["C2", "C1", "C2"]);
});
test("Login, diretoria, inativo, orçamento, acesso, senha, logout", async () => {
  const { run, token, login, secret } = await setup();
  await assert.rejects(login("disabled@example.org"));
  const d = await login("dir:" + dir);
  assert.equal(d.config, null);
  assert.deepEqual(d.users, []);
  await assert.rejects(
    run({ action: "budget", revision: 0, rows: [] }, d.token),
  );
  await assert.rejects(run({ action: "probe" }, d.token));
  await assert.rejects(run(create(), d.token));
  const req = { ...create(), email: "user@example.org" };
  assert.equal((await run(req, d.token)).result.solicitante, req.email);
  await assert.rejects(run({ action: "budget", revision: 0, rows: [] }, token));
  await run({ action: "logout" }, d.token);
  await assert.rejects(run({ action: "read" }, d.token));
  const next = randomUUID();
  await run({ action: "password", user: admin.email, password: secret, next });
  await assert.rejects(run({ action: "read" }, token));
  await assert.rejects(login());
  await login(admin.email, next);
});
test("Concorrência, repetição, falhas, aprovação, recusa e vínculo", async () => {
  const { run, token, fail, count, state, login } = await setup();
  const p = create(),
    second = await login(),
    send = (x) => run(x, token);
  fail("github");
  await assert.rejects(send(p));
  fail("");
  const [r, r2, r3] = await Promise.all([
    send(p),
    run(p, second.token),
    send(create()),
  ]);
  assert.equal(r.result.numero, r2.result.numero);
  assert.notEqual(r.result.numero, r3.result.numero);
  for (const c of [r.result, r3.result]) {
    const id = c.id,
      upload = {
        id,
        action: "drive",
        zip: zip(c),
        name: nome(c, "zip"),
      };
    await assert.rejects(send({ ...upload, zip: upload.zip.slice(0, -12) }));
    fail("drive");
    await assert.rejects(send(upload));
    fail("dispatch");
    await send({ id, action: "drive" });
    await send(upload);
    fail("dispatch");
    const pending = await send({ action: "send", id });
    assert.equal(pending.calls.find((x) => x.id === id).pending.length, 2);
    fail("");
    await send({ action: "send", id });
    await send({ action: "send", id });
    await assert.rejects(send({ action: "decision", id, status: "Recusado" }));
    const before = count();
    await assert.rejects(send({ action: "decision", id, status: "Parcial" }));
    assert.equal(state().calls.find((row) => row.id === id).status, "Pendente");
    assert.equal(count(), before);
    const status = c.id === p.id ? "Recusado" : "Aprovado";
    await send({ action: "decision", id, status, reason: "Teste" });
    await assert.rejects(send({ action: "decision", id, status: "Aprovado" }));
  }
  const redo = await send({ ...create(), origin: r.result.numero });
  assert.notEqual(redo.result.numero, r.result.numero);
  assert.equal(state().calls[0].status, "Recusado");
  assert.equal(count(), 7);
  const approved = state().calls[1];
  assert.equal(approved.dispatch.bpo.ok, true);
  assert.match(state().calls[0].file.name, / - CANCELADO.zip$/);
  await send({ action: "notify", id: approved.id });
  assert.equal(count(), 7);
  await send({
    action: "decision",
    id: approved.id,
    status: "Cancelado",
    reason: "Motivo",
  });
  const stopped = state().calls[1];
  assert.match(stopped.file.name, / - CANCELADO.zip$/);
  assert.ok(stopped.bpoWarning);
  assert.equal(stopped.file.hash, approved.file.hash);
  assert.equal(stopped.status, "Cancelado");
  assert.equal(stopped.data, approved.data);
  assert.equal(stopped.valor, approved.valor);
  assert.deepEqual(stopped.draft.attachments, approved.draft.attachments);
  const audit = state().events.filter((e) => e.numero === approved.numero);
  assert.ok(audit.some((e) => e.action === "Aprovado"));
  assert.ok(
    audit.some(
      (e) =>
        e.action === "Cancelado" &&
        e.details.reason === "Motivo" &&
        e.user === admin.email &&
        e.at,
    ),
  );
  assert.equal(count(), 8);
});

test("Destinatários ativos e rodapé único nas comunicações internas e ao solicitante", async () => {
  const { compose, recipients, message } = await import(
    "../server/mensagens.mjs"
  );
  const s = fixture();
  const c = register(s, admin, { ...create(), email: "recebe@example.org" });
  s.users = [admin, { ...admin, active: false, email: "off@example.org" }];
  s.config.bpo = {
    to: ["a@example.org", "off@example.org"],
    cc: ["A@example.org", "b@example.org"],
    bcc: ["c@example.org"],
    disabled: ["b@example.org"],
  };
  assert.deepEqual(recipients(s, c, "bpo"), {
    to: ["a@example.org"],
    cc: [],
    bcc: ["c@example.org"],
  });
  s.config.bpo.disabled.push("a@example.org");
  assert.throws(() => recipients(s, c, "bpo"));
  assert.deepEqual(recipients(s, c, "requester").to, ["recebe@example.org"]);
  assert.deepEqual(recipients(s, c, "approvers").to, [admin.email]);
  assert.throws(() => register(s, admin, { ...create(), email: "inválido" }));
  const mails = [
    message("Confirmação", footer + footer),
    compose(c, "approvers"),
  ];
  for (const status of ["Pendente", "Recusado", "Cancelado", "Aprovado"])
    mails.push(compose({ ...c, status }, "requester"));
  for (const m of mails) {
    assert.equal(m.body.split(footer).length, 2);
    assert.equal(m.htmlBody.split(footer).length, 2);
    assert.doesNotMatch(m.subject + m.htmlBody, /\[teste\]|homologa/i);
  }
});

test("Aviso interno separado mesmo quando o solicitante é um dos três aprovadores", async (t) => {
  const { processCall } = await import("../server/mensagens.mjs");
  const prior = process.env.DAF_APPROVER_EMAILS;
  t.after(() => {
    if (prior === undefined) delete process.env.DAF_APPROVER_EMAILS;
    else process.env.DAF_APPROVER_EMAILS = prior;
  });
  const s = fixture(),
    group = [admin.email, "segundo@example.org", "financeiro@example.org"];
  process.env.DAF_APPROVER_EMAILS = group.join(",");
  s.users = [...group, "outro@example.org"].map((email) => ({
    ...admin,
    email,
  }));
  const c = register(s, admin, create());
  c.file = { id: "arquivo", hash: "abc", name: "chamado.zip" };
  c.validated = true;
  s.config.reembolso = { to: [admin.email], cc: group.slice(1), bcc: [] };
  const messages = [];
  const send = async (action, d) => {
    assert.equal(action, "dispatch");
    messages.push(d);
    return "aceito";
  };
  for (let i = 0; i < 2; i++) await processCall(s, c, async () => {}, send);
  assert.deepEqual(
    messages.map((m) => m.type),
    ["requester", "approvers"],
  );
  assert.deepEqual(
    messages.map((m) => m.destination.to),
    [[admin.email], [admin.email]],
  );
  assert.deepEqual(messages[1].destination.cc, group.slice(1));
  assert.equal(messages[1].file.hash, "abc");
  assert.ok(!messages[0].file && !messages[0].destination.cc.length);
  assert.ok(messages.every((m) => !m.destination.bcc.length));
  assert.notEqual(messages[0].key, messages[1].key);
});

test("Ativação não envia históricos e falha do BPO aceita retomada sem duplicar a confirmação", async () => {
  const { processCall } = await import("../server/mensagens.mjs");
  const s = fixture();
  s.users = [admin];
  s.config.bpo = {
    enabled: true,
    to: ["bpo@example.org"],
    cc: ["copia@example.org"],
    bcc: ["sigilo@example.org"],
  };
  const c = register(s, admin, create());
  Object.assign(c, {
    status: "Aprovado",
    decidedAt: new Date().toISOString(),
    decidedBy: admin.email,
    validated: true,
    file: { id: "doc", hash: "abc" },
    dispatch: { approvers: { ok: true } },
  });
  const events = [];
  let fail = true;
  const send = async (action, d) => {
    events.push(d.type);
    if (d.type === "bpo" && fail) throw Error();
    return "aceito";
  };
  const run = () => processCall(s, c, async () => {}, send);
  await run();
  assert.deepEqual(events, ["requester"]);
  c.bpoEligible = true;
  c.contaRelatorio = "";
  s.budget = [{...project, conta: ""}];
  await run();
  assert.match(c.pending.join(" "), /C1 ou C2/);
  assert.deepEqual(events, ["requester"]);
  s.budget[0].conta = "C2";
  await run();
  assert.equal(c.conta, "C2");
  assert.match(compose(c, "bpo").body, /Conta de pagamento: C2/);
  s.budget[0].conta = "C1";
  assert.equal(c.dispatch.bpo.ok, false);
  assert.match(c.pending.join(" "), /BPO/);
  fail = false;
  s.config.bpo.enabled = false;
  await run();
  assert.equal(events.length, 2);
  s.config.bpo.enabled = true;
  await run();
  await run();
  assert.equal(c.dispatch.bpo.ok, true);
  assert.equal(c.conta, "C2");
  assert.deepEqual(events, ["requester", "bpo", "bpo"]);
});

test("Migração separa os dois grupos internos e evita escolher um BPO conflitante", async () => {
  const { splitEmailGroups } = await import("../server/rules.mjs");
  const r = (a) => ({ to: [a], cc: [], bcc: [] });
  const before = {
    internal: r("equipe@example.org"),
    pagamento: r("p@example.org"),
    reembolso: r("r@example.org"),
  };
  const c = splitEmailGroups(before);
  assert.deepEqual(c.reembolso, before.internal);
  c.pagamento.to[0] = "outro@example.org";
  assert.deepEqual(c.reembolso, before.internal);
  assert.equal(c.bpo.enabled, false);
  assert.deepEqual(c.bpo.to, []);
  assert.deepEqual(c.previousBpo.pagamento, before.pagamento);
  assert.deepEqual(splitEmailGroups(c), c);
});

test("Nome do solicitante obrigatório e BPO recebe os dados do formulário", () => {
  for (const kind of ["pagamento", "reembolso"]) {
    const p = create();
    p.kind = kind;
    p.draft.header.emergency = true;
    p.draft.header.emergencyReason = "teste";
    for (const name of [undefined, "", "   ", null]) {
      p.draft.header.requesterName = name;
      assert.throws(() => register(fixture(), admin, p), /nome do solicitante/i);
    }
    p.draft.header.requesterName = "Ana";
    p.draft.justification = "Projeto A & B <teste>";
    const c = register(fixture(), admin, p);
    const mail = compose({...c,status:"Aprovado"}, "bpo");
    assert.equal(mail.subject, c.emailSubject.replace("PENDENTE","APROVADO"));
    assert.match(mail.body,/10. Solicitante: Ana/);
    assert.match(mail.body,/9. Dados bancários: Conta de pagamento: C1/);
    for(const status of ["Pendente","Recusado","Cancelado","Aprovado"]) {
      const msg = compose({...c,status,reason:"Corrija o valor"}, "requester");
      assert.ok(msg.subject.startsWith("CHAMADO "+status.toUpperCase()+" - "));
      if(status==="Recusado") assert.match(msg.body,/Motivo da recusa: Corrija o valor/);
    }
    assert.match(mail.htmlBody, /A &amp; B &lt;teste&gt;/);
    assert.ok(!mail.htmlBody.includes(footer));
  }
});
test("Outra diretoria recebe dados do projeto sem valores orçamentários", async () => {
  const {run, token, state, login} = await setup();
  const other = "Diretoria de Eventos - DEV";
  const user = state().users.find(u => u.role === "DIRETORIA");
  user.defaultDiretoria = other;
  user.email = "dir:" + other.toLowerCase();
  state().budget = [{...project, diretoria:other, budgetReceita:"confidencial", budgetCusto:"confidencial"}];
  const p = create();
  p.draft.header.dir = other;
  p.draft.header.budgetInfo = "confidencial";
  const {result:c} = await run(p, token);
  const d = await login(user.email);
  const detail = {action:"detail", id:c.id};
  const restricted = await run(detail, d.token);
  assert.equal(restricted.canViewBudget,false);
  assert.equal(restricted.budget[0].conta,"C1");
  assert.equal(restricted.result.draft.header.cc,"CC");
  assert.doesNotMatch(JSON.stringify(restricted),/confidencial|budgetInfo|budgetReceita|budgetCusto/);
  assert.equal((await run(detail,token)).result.draft.header.budgetInfo,"confidencial");
});

test("Histórico inclui os protocolos anteriores em ordem cronológica",async()=>{
  const {run,token,state} = await setup();
  const prev = [];
  for(let i=0;i<2;i++){
    const req = {...create(),origin:prev.at(-1)};
    const {result} = await run(req,token);
    const call = (await run({action:"detail",id:result.id},token)).result;
    assert.deepEqual(call.previousNumbers,prev);
    state().calls.find(c=>c.id===result.id).status="Recusado";
    prev.push(result.numero);
  }
  for(const origin of prev)
    await assert.rejects(run({...create(),origin},token),/refazer uma vez/);
  assert.ok((await run({action:"read"},token)).calls.every(c=>!c.canRedo));
});

test("Prazo inclusivo das notas e despesas na virada de ano e em fevereiro",()=>{
  for(const kind of ["pagamento","reembolso"]){
    for(const [date,today,limit,ok] of [
      ["2026-12-08","2027-01-02",2,true],["2026-12-08","2027-01-03",2,false],
      ["2026-12-08","2027-01-03",3,true],["2028-01-01","2028-02-29",31,true],
      ["2028-01-01","2028-03-01",31,false],["","2027-01-02",2,false],
      ["2027-02-30","2027-03-01",2,false],["2027-01-03","2027-01-02",2,false]
    ]){
      const p=create(), s=fixture(), now=new Date(today+"T12:00Z");
      p.kind=kind;
      s.config.deadlineDay=limit;
      Object.assign(p.draft.header,{requestDate:today,emergency:true,emergencyReason:"Urgência",
        paymentDateISO:calendar(new Date(+now+86400000))});
      Object.assign(p.draft.expenses[0],{date,classification:kind==="pagamento"?"Nota Fiscal":"Material"});
      const submit=()=>register(s,admin,p,now);
      if(ok) assert.ok(submit().numero);
      else assert.throws(submit,/Item 1/);
    }
  }
});
test("Configurações validam prazo e link do manual",async()=>{
  const {run,state,token}=await setup();
  const config=structuredClone(state().config);
  for(const deadlineDay of [0,32,1.5])
    await assert.rejects(run({action:"config",revision:state().revision,config:{...config,deadlineDay}},token),/dia de envio/);
  await assert.rejects(run({action:"config",revision:state().revision,config:{...config,manualUrl:"javascript:alert(1)"}},token),/link válido/);
  const saved=await run({action:"config",revision:state().revision,config:{...config,manualUrl:"https://example.org/manual",deadlineDay:7}},token);
  assert.equal(saved.deadlineDay,7);
  assert.equal(saved.manualUrl,"https://example.org/manual");
});

test("Troca e login com oito caracteres, rejeição com sete",async()=>{
  const {run,login,secret}=await setup();
  const next=randomUUID().slice(0,8);
  await assert.rejects(password(next.slice(1)),/8 a 256/);
  await run({action:"password",user:admin.email,password:secret,next});
  assert.ok((await login(admin.email,next)).token);
});

test("Recusa após aprovação é exclusiva do BPO, exige motivo e permite uma correção",async()=>{
  const {run,login,token,state,count}=await setup();
  const email="pagador@example.org";
  state().users.push({email,role:"BPO",active:true,hash:state().users[0].hash});
  const bpo=(await login(email)).token;
  const {result:c}=await run(create(),token);
  const id=c.id;
  await run({action:"drive",id,zip:zip(c),name:nome(c,"zip")},token);
  const refuse={action:"decision",id,status:"Recusado",reason:"Conta divergente"};
  await assert.rejects(run({...refuse,status:"Recusado pelo BPO"},token));
  await run({action:"decision",id,status:"Aprovado"},token);
  const before=count();
  for(const status of ["Recusado","Recusado pelo BPO"])
    await assert.rejects(run({...refuse,status},token),/Somente o perfil BPO/);
  await assert.rejects(run({...refuse,reason:"  "},bpo),/Justificativa/);
  assert.equal(state().calls[0].status,"Aprovado");
  await run(refuse,bpo);
  const call=state().calls[0];
  assert.equal(call.status,"Recusado pelo BPO");
  assert.equal(call.notified,call.status);
  assert.equal(call.decidedBy,email);
  assert.equal(call.bpoEligible,false);
  assert.equal(call.bpoWarning,undefined);
  assert.match(call.file.name,/CANCELADO\.zip$/);
  assert.equal(count(),before+1);
  await run({action:"notify",id},token);
  assert.equal(count(),before+1);
  const detail=(await run({action:"detail",id},token)).result;
  assert.ok(detail.history.some(e=>e.action===call.status));
  const req=()=>({...create(),origin:c.numero});
  await run(req(),token);
  await assert.rejects(run(req(),token),/refazer uma vez/);
});

test("Sincronização entre usuários respeita permissões, sessão e gravação confirmada", async()=>{
  const {run,token,state,login,fail}=await setup();
  const outsider={...state().users[0],role:"VOLUNTARIO",email:"fora@example.org",canEditBudget:false,canManageUsers:false};
  const viewer={...outsider,role:"APROVADORES",email:"controle@example.org"};
  state().users.push(outsider,viewer);
  const other=await login(outsider.email), watch=await login(viewer.email);
  const sync={action:"sync",since:watch.revision};
  assert.deepEqual(await run(sync,watch.token),{revision:watch.revision});
  fail("github");
  await assert.rejects(run(create(),token));
  assert.equal((await run(sync,watch.token)).calls,undefined);
  fail("");
  const {result}=await run(create(),token);
  assert.deepEqual((await run(sync,other.token)).calls,[]);
  const update=await run(sync,watch.token);
  assert.equal(update.calls[0].numero,result.numero);
  assert.equal(update.calls[0].draft,undefined);
  assert.equal(update.calls[0].archive,undefined);
  assert.equal(update.users,undefined);
  assert.equal(update.config,undefined);
  await run({action:"logout"},watch.token);
  await assert.rejects(run(sync,watch.token),/Sessão/);
});

test("Chamado de outro usuário não invalida rascunho em edição", async()=>{
  const {run,token,state,login}=await setup();
  state().users.push({...state().users[0],email:"outro@example.org"});
  const other=await login("outro@example.org");
  const draft={action:"draft",kind:"reembolso",draft:create().draft,revision:other.revision};
  await run(create(),token);
  await run(draft,other.token);
  await assert.rejects(run(draft,other.token),/Rascunho alterado/);
});

test("Senha temporária exige troca antes de emitir sessão para e-mail e diretoria",async()=>{
  const {run,state,login,secret}=await setup();
  for(const email of [admin.email,"dir:"+dir.toLowerCase()]){
    state().users.find(u=>u.email===email).mustChangePassword=true;
    const result=await login(email);
    assert.deepEqual(result,{result:{mustChangePassword:true}});
    const change=next=>run({action:"password",user:email,password:secret,next});
    await assert.rejects(change(secret),/diferente/);
    await assert.rejects(change("12345678"),/previsível/);
    const next=randomUUID();
    await change(next);
    await assert.rejects(login(email),/Credenciais/);
    assert.ok((await login(email,next)).token);
  }
});

test("Seis falhas bloqueiam só a conta por 30 segundos, sem renovar o prazo", async t => {
  const { login, run, secret } = await setup();
  let now = Date.now();
  t.mock.method(Date, "now", () => now);
  for (let i = 0; i < 6; i++) {
    await assert.rejects(login(admin.email, "x"), /8 a 256/);
    if (i < 5) now += 7000;
  }
  await assert.rejects(login(), /30 segundos/);
  assert.ok((await login("dir:" + dir.toLowerCase())).token);
  now += 29999;
  await assert.rejects(run({ action: "password", user: admin.email.toUpperCase(),
    password: secret, next: randomUUID() }), /1 segundo\./);
  now++;
  assert.ok((await login()).token);
});

test("Senha provisória comum nunca concede sessão e deixa de funcionar após a troca", async () => {
  const {run, login, state, token} = await setup();
  const temporary = randomBytes(4).toString("hex");
  for (const email of [admin.email, "dir:" + dir.toLowerCase()]) {
    const u = state().users.find(user => user.email === email);
    u.hash = await password(temporary);
    u.mustChangePassword = true;
    await assert.rejects(run({action:"read"},token), /Sessão inválida/);
    assert.deepEqual(await login(email,temporary), {result:{mustChangePassword:true}});
    const next = randomUUID();
    const change = value => run({action:"password", user:email, password:temporary, next:value});
    await assert.rejects(change(temporary), /diferente/);
    await change(next);
    await assert.rejects(login(email, temporary), /Credenciais/);
    assert.ok((await login(email, next)).token);
  }
});

test("Decisão salva antes do Google, sem travar outra conta nem repetir comunicações",async()=>{
  const fixture = await setup();
  const {result:c}=await fixture.run(create(),fixture.token);
  await fixture.run({action:"drive",id:c.id,zip:zip(c),name:nome(c,"zip")},fixture.token);
  let saved=structuredClone(fixture.state()), writes=0, reads=0;
  const store={
    read:async()=>{reads++;return {state:structuredClone(saved),sha:saved.revision}},
    write:async(s,sha)=>{assert.equal(saved.revision,sha);saved=structuredClone(s);writes++;return s.revision}
  };
  const hold=Promise.withResolvers(),done=Promise.withResolvers(),sent=[];
  const run=service(store,async(action,d)=>{
    sent.push(action);
    await hold.promise;
    if(action==="rename") return {id:d.id,name:d.name};
    return "aceito";
  });
  const user=admin.email;
  const {token}=await run({action:"login",user,password:fixture.secret});
  const choose={action:"decision",status:"Recusado",reason:"Rever",id:c.id,background:true};
  const {update}=await run(choose,token);
  assert.equal(writes,1);
  assert.equal(update.calls[0].status,"Recusado");
  assert.ok(update.calls[0].deliveryId);
  assert.equal(update.calls[0].notified,"Pendente");
  const prior=reads;
  const redo=await run({action:"redo",id:c.id},token);
  assert.equal(reads,prior);
  assert.equal(redo.result.numero,c.numero);
  assert.deepEqual(redo.result.draft.attachments,c.draft.attachments);
  await assert.rejects(run(choose,token),/andamento/);
  await assert.rejects(run({action:"redo",id:c.id},"inválido"),/Sessão/);
  const other=await run(create(),token);
  assert.notEqual(other.result.id,c.id);
  const write=store.write;
  store.write=async(...args)=>{const rev=await write(...args);done.resolve();return rev};
  hold.resolve();
  await done.promise;
  assert.equal(saved.calls.length,2);
  assert.equal(writes,3);
  assert.equal(saved.calls[0].deliveryId,undefined);
  assert.equal(saved.calls[0].notified,"Recusado");
  assert.deepEqual(sent,["rename","dispatch"]);
  assert.ok(saved.events.some(x=>x.action==="Arquivo renomeado"));
  await run({action:"notify",id:c.id},token);
  assert.deepEqual(sent,["rename","dispatch"]);
});

test("Reinício retoma somente a notificação que já estava registrada e preserva o ZIP do BPO",async()=>{
  const f=await setup();
  const {result:c}=await f.run(create(),f.token);
  await f.run({action:"drive",id:c.id,zip:zip(c),name:nome(c,"zip")},f.token);
  const state=structuredClone(f.state());
  const call=state.calls[0];
  Object.assign(call,{deliveryId:randomUUID(),status:"Aprovado",decidedBy:admin.email,
    decidedAt:new Date().toISOString(),bpoEligible:true});
  const done=Promise.withResolvers(),sent=[];
  service({read:async()=>({state:structuredClone(state)}),write:async s=>done.resolve(s)},async(a,d)=>{
    sent.push(d.type);
    if(d.type==="bpo") {
      assert.equal(d.file.hash,call.file.hash);
      throw Error("simulação");
    }
    return "aceito";
  },state);
  const updated=await done.promise;
  assert.deepEqual(sent,["requester","bpo"]);
  assert.equal(updated.calls[0].notified,"Aprovado");
  assert.equal(updated.calls[0].deliveryId,undefined);
  assert.match(updated.calls[0].pending.join(" "),/BPO/);
});

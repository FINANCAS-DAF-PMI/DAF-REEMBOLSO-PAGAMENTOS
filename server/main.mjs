import { app } from "./app.mjs";
import { dataStore } from "./cloud.mjs";
import { google } from "./storage.mjs";
import { password } from "./service.mjs";
import { initial, check, email } from "./rules.mjs";
const env = process.env;
if (process.argv.includes("--init")) {
  const s = initial();
  check(email(env.ADMIN_EMAIL), "E-mail inválido");
  s.users.push({
    email: env.ADMIN_EMAIL.toLowerCase(),
    role: "DAF_ADMIN",
    active: true,
    defaultDiretoria: "Diretoria de Administração & Finanças - DAF",
    canManageUsers: true,
    canEditBudget: true,
    canReembolso: true,
    canPagamento: true,
    hash: await password(env.ADMIN_PASSWORD),
  });
  await dataStore().write(s);
  console.log("Inicializado");
} else {
  if (env.RENDER_EXTERNAL_URL) {
    check(env.RENDER_EXTERNAL_URL.startsWith("https://") &&
      env.GAS_URL?.startsWith("https://script.google.com/macros/s/") &&
      env.GAS_SECRET?.length>=32 && env.DAF_APPROVER_EMAILS?.trim() &&
      env.DAF_REQUESTER_EMAILS?.trim(), "Confira as configurações do Render.");
  }
  const store=dataStore();
  const {state}=await store.read();
  app(store,google,env,state).listen(Number(env.PORT || 8080), env.HOST || "127.0.0.1");
}

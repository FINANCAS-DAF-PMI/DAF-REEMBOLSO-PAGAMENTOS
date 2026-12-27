// Importação única. A API do GitHub exige o SHA para sobrescrever um arquivo existente.
import { readFile } from "node:fs/promises";
import { isDeepStrictEqual } from "node:util";
import { github, open } from "./storage.mjs";
import { check } from "./rules.mjs";

const file=process.env.DATA_FILE;
check(file && file!=="daf.bin" && process.argv[2],"Informe DATA_FILE novo e o caminho da base cifrada.");
const input=await readFile(process.argv[2]);
const state=open(input,Buffer.from(process.env.DATA_KEY,"hex"));
check(Number.isInteger(state.revision) && Array.isArray(state.calls) && state.users?.length && state.config,
  "Base de origem inválida");
const store=github();
const sha=await store.write(state);
const saved=await github().read();
check(saved.sha===sha && isDeepStrictEqual(saved.state,state),"Divergência na leitura de retorno");
console.log("Cópia verificada", {revision:state.revision,users:state.users.length,calls:state.calls.length,projects:state.budget.length});

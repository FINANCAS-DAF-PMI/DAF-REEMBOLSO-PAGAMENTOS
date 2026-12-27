import { check } from "./rules.mjs";
import { seal, open, github } from "./storage.mjs";

export function dataStore() {
  const provider=process.env.DATA_PROVIDER || "github";
  check(["gcs","github"].includes(provider),"Provedor de armazenamento inválido");
  return provider==="gcs" ? cloudStorage() : github();
}

// Uma única base cifrada. A geração do objeto impede que uma versão antiga
// sobrescreva outra gravação. A identidade de execução vem do Cloud Run.
export function cloudStorage(env=process.env, request=fetch) {
  const file=env.DATA_FILE || "daf.bin", bucket=env.GCS_BUCKET;
  check(/^[a-z0-9_-]+\.bin$/i.test(file) && /^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/.test(bucket||"")
    && /^[a-f0-9]{64}$/i.test(env.DATA_KEY || ""), "Confira GCS_BUCKET, DATA_FILE e DATA_KEY.");
  const key=Buffer.from(env.DATA_KEY,"hex");
  const base="https://storage.googleapis.com", path="/storage/v1/b/"+bucket+"/o";
  let token, expires=0, cached;
  async function send(url,body) {
    if (Date.now()>=expires) {
      const identity=await request("http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token",{
        headers:{"Metadata-Flavor":"Google"},redirect:"error",signal:AbortSignal.timeout(5000)
      });
      check(identity.ok,"Identidade do Google indisponível.");
      const data=await identity.json();
      check(data.access_token && data.expires_in>0,"Credencial da conta de serviço indisponível.");
      token=data.access_token;
      expires=Date.now()+(data.expires_in-60)*1000;
    }
    const res=await request(base+url,{
      method:body?"POST":"GET",body,redirect:"error",signal:AbortSignal.timeout(60000),
      headers:{Authorization:"Bearer "+token,...(body?{"Content-Type":"application/octet-stream"}:{})}
    });
    if (res.status===401) expires=0;
    check(res.status!==412,"A base foi alterada. Atualize antes de repetir.");
    check(res.ok,"Google Cloud Storage indisponível ("+res.status+").");
    return res;
  }
  async function generation(res) {
    const {generation:version}=await res.json();
    check(/^[0-9]+$/.test(version),"Geração do objeto indisponível.");
    return version;
  }
  return {
    async read() {
      const object=path+"/"+file;
      const sha=await generation(await send(object+"?fields=generation"));
      if (cached?.sha!==sha) {
        const response=await send(object+"?alt=media&ifGenerationMatch="+sha);
        cached={sha,bytes:Buffer.from(await response.arrayBuffer())};
      }
      return {sha,state:open(cached.bytes,key)};
    },
    async write(state,previous="0") {
      check(/^[0-9]+$/.test(previous),"Versão inválida");
      const bytes=seal(state,key);
      const sha=await generation(await send("/upload"+path+"?uploadType=media&name="+file+
        "&ifGenerationMatch="+previous+"&fields=generation",bytes));
      cached={sha,bytes};
      return sha;
    }
  };
}

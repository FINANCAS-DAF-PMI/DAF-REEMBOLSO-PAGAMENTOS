import {test} from "node:test";
import assert from "node:assert/strict";
import {once} from "node:events";
import {randomUUID} from "node:crypto";
import {app} from "../server/app.mjs";
import {initial} from "../server/rules.mjs";
import {password} from "../server/service.mjs";

test("HTTP local e HTTPS autorizado compartilham chamadas. Origem desconhecida é bloqueada",async t=>{
  const secret=randomUUID();
  const state=initial();
  state.users=[{email:"operacao@example.org",hash:await password(secret),role:"DAF_ADMIN",active:true}];
  let reads=0;
  const env={ORIGIN:"http://127.0.0.1:8081",REMOTE_ORIGIN:"https://daf.example.org"};
  const server=app({read:async()=>{reads++;return {state:structuredClone(state)};}},null,env);
  server.listen(0,"127.0.0.1");
  t.after(()=>server.close());
  await once(server,"listening");
  const base="http://127.0.0.1:"+server.address().port;
  const send=(origin,p,token="")=>fetch(base+"/api",{method:"POST",headers:{origin,"X-DAF-Session":"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify(p)});
  const login={action:"login",user:state.users[0].email,password:secret};
  assert.equal((await send("https://other.example.org",login)).status,400);
  assert.equal(reads,0);
  const local=await (await send(env.ORIGIN,login)).json();
  assert.ok(local.token);
  state.calls.push({id:randomUUID(),numero:"PAGDAF26001",status:"Pendente"});
  state.revision++;
  const remote=await (await send(env.REMOTE_ORIGIN,login)).json();
  const sync=await (await send(env.ORIGIN,{action:"sync",since:local.revision},local.token)).json();
  assert.deepEqual(sync.calls,remote.calls);
  assert.equal(sync.calls[0].numero,"PAGDAF26001");
  assert.equal(reads,2);
  assert.equal((await fetch(base+"/.env")).status,400);
  const asset = await fetch(base+"/");
  assert.equal(asset.status,200);
  assert.ok(asset.headers.get("etag"));
  assert.equal((await fetch(base+"/",{headers:{"If-None-Match":asset.headers.get("etag")}})).status,304);
  assert.equal((await send(env.ORIGIN,{action:"sync",since:remote.revision},local.token)).headers.get("cache-control"),"no-store");
});

test("Render aceita a URL automática, expõe saúde sem dados e rejeita outras origens",async t=>{
  const env={RENDER_EXTERNAL_URL:"https://exemplo.onrender.com"};
  let reads=0;
  const server=app({read:async()=>{reads++;return {state:initial()};}},null,env);
  server.listen(0,"127.0.0.1");
  t.after(()=>server.close());
  await once(server,"listening");
  const base="http://127.0.0.1:"+server.address().port;
  assert.equal(await (await fetch(base+"/healthz")).text(),"ok");
  for(const origin of [env.RENDER_EXTERNAL_URL,"https://outro.onrender.com"]){
    const res=await fetch(base+"/api",{method:"OPTIONS",headers:{origin}});
    assert.equal(res.status,origin===env.RENDER_EXTERNAL_URL?200:400);
  }
  assert.equal(reads,0);
});

import {test} from "node:test";
import assert from "node:assert/strict";
import {cloudStorage} from "../server/cloud.mjs";

test("Cloud Storage simulado protege conteúdo, reinício e gravações concorrentes",async()=>{
  const env={GCS_BUCKET:"projeto-teste",DATA_KEY:"a5".repeat(32),DATA_FILE:"operacao.bin"};
  let generation="0",bytes;
  async function request(url,opts){
    const u=new URL(url);
    if(u.hostname==="metadata.google.internal"){
      assert.equal(opts.headers["Metadata-Flavor"],"Google");
      return Response.json({access_token:"teste",expires_in:3600});
    }
    assert.equal(u.hostname,"storage.googleapis.com");
    assert.equal(opts.headers.Authorization,"Bearer teste");
    const match=u.searchParams.get("ifGenerationMatch");
    if(match!==null && match!==generation)return new Response(null,{status:412});
    if(opts.method==="POST"){
      assert.ok(u.pathname.startsWith("/upload/"));
      assert.equal(u.searchParams.get("name"),"operacao.bin");
      assert.equal(match,generation);
      bytes=opts.body;
      generation=String(BigInt(generation)+1n);
    }else if(u.searchParams.get("alt")==="media"){
      assert.equal(match,generation);
      return new Response(bytes);
    }
    return Response.json({generation});
  }
  const store=cloudStorage(env,request);
  const input={calls:["Chamado fictício"],revision:1};
  const v=await store.write(input);
  assert.ok(!bytes.includes("Chamado fictício"));
  assert.deepEqual((await cloudStorage(env,request).read()).state,input);
  await assert.rejects(store.write(input),/alterada/);
  await store.write({...input,revision:2},v);
  await assert.rejects(store.write(input,v),/alterada/);
  assert.equal((await store.read()).state.revision,2);
  await assert.rejects(cloudStorage({...env,DATA_KEY:"22".repeat(32)},request).read());
});

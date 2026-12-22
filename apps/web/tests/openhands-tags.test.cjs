"use strict";
const assert = require("node:assert/strict");
const harness = require("./harness-web.cjs");
function make(opts={}){
  const seen=[], cloud=[], tags={server:"keep"}, id="abcdef0123456789abcdef0123456789";
  const ctx={URL,AbortController,setTimeout,clearTimeout,console,GW_PORTS:{}, APP_VERSION:"1.9.24",
    S:{owner:"owner",repo:"library",book:{branch:"buch/gruene-insel"},cfg:{project:{language:"de"}}},OH_LAST:{},
    ohFetch:async(path,o)=>{cloud.push(path);return [{id,conversation_url:opts.url||`https://sandbox.prod-runtime.all-hands.dev/api/conversations/${id}`,session_api_key:"runtime-credential"}];},
    fetch:async(url,o)=>{seen.push({url,...o});if(opts.fail) throw new Error("runtime-credential leaked in remote error");
      if(o.method==="PATCH") Object.assign(tags,JSON.parse(o.body).tags);
      return {ok:true,json:async()=>({tags:{...tags,...(opts.unconfirmed?{auftrag:"different"}:{})}})};
    }};
  harness.run(ctx,["openhands-tags-web.js"]);
  return {ctx,seen,cloud,id};
}
(async()=>{
  const {ctx}=make();
  const clean=ctx.ohTagsBuild({auftrag:"Fakten Prüfung",buch:"Über die Größe",release:"1.9.24",extra:"no",figur:"sk-secret",rolle:"Bearer geheim",serie:"x".repeat(300)});
  assert.equal(clean.auftrag,"fakten-pruefung");assert.equal(clean.buch,"ueber-die-groesse");
  assert.equal(clean.serie.length,256);assert.equal(clean.extra,undefined);assert.equal(clean.figur,undefined);assert.equal(clean.rolle,undefined);
  assert.deepEqual(Object.keys(ctx.ohTagsBuild({auftrag:"",buch:null})),[]);
  const snap=ctx.ohTagsContext({auftrag:"figurengespraech",rolle:"figur",model:"anthropic/claude-test",figur:"echter-name"});
  ctx.S.chap=0;ctx.S.lib={series:[{id:"reihe-a",volumes:["buch/gruene-insel"]}]};
  const chapter=ctx.ohTagsContext({auftrag:"lektorat"});assert.equal(chapter.kapitel,"1");assert.equal(chapter.serie,"reihe-a");
  ctx.S.book.branch="buch/anderes";
  assert.equal(snap.buch,"gruene-insel");assert.equal(snap.figur,undefined);assert.equal(snap.verbindung,"openhands-anthropic-claude-test");
  const ok=make();const result=await ok.ctx.ohTagsApply(ok.id,{auftrag:"anker",webapp:"1.9.24"});
  assert.equal(result.state,"ok");assert.equal(ok.seen.map(x=>x.method).join(","),"GET,PATCH,GET");
  assert.equal(JSON.parse(ok.seen[1].body).tags.server,"keep");
  assert.equal(JSON.parse(ok.seen[1].body).tags.auftrag,"anker");
  assert.equal(ok.seen[1].headers["X-Session-API-Key"],"runtime-credential");
  assert.equal(ok.seen[1].headers.Authorization,undefined);assert.equal(ok.seen[1].redirect,"error");
  assert(!ok.seen[1].body.includes("runtime-credential"));assert.equal(ok.cloud.length,1);
  for(const url of ["http://sandbox.prod-runtime.all-hands.dev/api/conversations/"+ok.id,"https://evil.example/api/conversations/"+ok.id,"https://sandbox.prod-runtime.all-hands.dev/api/conversations/other","https://key@sandbox.prod-runtime.all-hands.dev/api/conversations/"+ok.id]){
    const bad=make({url});assert.equal((await bad.ctx.ohTagsApply(bad.id,{auftrag:"anker"})).state,"warn");assert.equal(bad.seen.length,0);
  }
  for(const opts of [{fail:true},{unconfirmed:true}]){
    const bad=make(opts);const r=await bad.ctx.ohTagsApply(bad.id,{auftrag:"anker"});
    assert.equal(r.state,"warn");assert(!JSON.stringify(r).includes("runtime-credential"));
    assert.equal(bad.cloud.length,1);assert(!bad.seen.some(x=>x.method==="POST"));
  }
  console.log("openhands-tags: Normalisierung, Datenschutz, Agent-Merge/Bestätigung, sichere URLs und Fehler ohne Zweitstart grün");
})().catch(e=>{console.error(e);process.exitCode=1;});

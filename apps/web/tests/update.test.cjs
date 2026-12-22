// Update-Ablauf der installierbaren Web-App (#839). Aufruf: node apps/web/tests/update.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const src = fs.readFileSync(path.join(__dirname, "..", "update-web.js"), "utf8");
function setup(){
  const mem = {}, doc = {}, swListeners = {}, regListeners = {}, banner = {hidden:true, innerHTML:"", textContent:""};
  let data = {version:"1.7.0", build:"same"}, fail = false, fetches = 0, reloads = 0, flushes = 0, asks = [], items = [];
  const registration = {waiting:null, update:async () => {}, addEventListener:(n, fn) => {regListeners[n]=fn;}};
  const ctx = {
    APP_BUILD:"same", APP_VERSION:"1.7.0", store:{get:k => mem[k] ?? null, set:(k,v) => {mem[k]=v;}}, NET:{online:false},
    navigator:{onLine:false, serviceWorker:{controller:{}, register:async () => registration, addEventListener:(n,fn) => {swListeners[n]=fn;}}},
    location:{protocol:"http:", hostname:"app.example", href:"https://app.example/app/index.html", reload:() => {reloads++;}},
    document:{hidden:false, addEventListener:(n,fn) => {doc[n]=fn;}}, $:id => id === "update" ? banner : null, esc:String,
    fetch:async () => {fetches++; if(fail) throw new Error("offline"); return {ok:true,json:async()=>data};},
    GW_PORTS:{outbox:{flush:async()=>{flushes++; items=[];}}}, OB:{all:async()=>items}, GW_EDITOR:{active:null},
    confirm:msg => {asks.push(msg); return true;}, caches:{names:[], keys:async function(){return this.names.slice();}, delete:async function(n){this.names=this.names.filter(x=>x!==n);return true;}},
    setTimeout:fn => {ctx.timeout=fn;return 1;}, clearTimeout:()=>{}, Promise, Date, URL, String, Number, Array, Object, Math, JSON
  };
  vm.createContext(ctx); vm.runInContext(src + "\nthis.api={UPD,updCheck,updApply,updWatch,updResetShell,updSettingsHtml,updText,updEditorDirty};",ctx);
  return {ctx, api:ctx.api, mem, doc, swListeners, regListeners, banner, registration,
    setOnline(v){ctx.NET.online=v;ctx.navigator.onLine=v;}, setData(v){data=v;}, fail(v){fail=v;}, counts:()=>({fetches,reloads,flushes,asks}), items(v){items=v;}, setReload(v){reloads=v;}, swListeners};
}
(async()=>{
  const t=setup(), {ctx,api}=t;
  // Der erste Lauf startet offline; ein erzwungener Klick prüft auch innerhalb des 30-Minuten-Fensters erneut.
  assert.equal((await api.updCheck(true)).state,"offline"); t.setOnline(true);
  assert.equal((await api.updCheck(true)).state,"aktuell"); assert.equal(t.counts().fetches,1);
  t.setData({version:"1.7.1",build:"other"});
  assert.equal((await api.updCheck(false)).skipped,true); assert.equal(t.counts().fetches,1,"30-Minuten-Drossel greift");
  assert.equal((await api.updCheck(true)).state,"neu"); assert.equal(api.UPD.ready,true); assert.match(t.banner.innerHTML,/Neue Version 1\.7\.1 verfügbar/);
  assert.match(api.updSettingsHtml({state:"neu",version:"1.7.1",build:"other"}),/Neue Version 1\.7\.1 verfügbar/);
  assert.match(api.updSettingsHtml({state:"neu",version:"1.7.1",build:"other"}),/Jetzt neu starten/);

  // Neuer Bau derselben Version (#1672): keine „neue Version“ melden, sondern die Baukennung nennen.
  t.setData({version:"1.7.0",build:"0123456789abcdef"});
  assert.equal((await api.updCheck(true)).state,"neu");
  assert.match(t.banner.innerHTML,/Neue Fassung \(Bau 0123456789ab\) bereit/);
  assert.doesNotMatch(t.banner.innerHTML,/Neue Version/);
  // Gleicher Stand auch in den Einstellungen: Hinweis ohne Versionsnummer (#1672).
  const setupd = api.updSettingsHtml({state:"neu",version:"1.7.0",build:"0123456789abcdef"});
  assert.match(setupd,/Neue Fassung \(Bau 0123456789ab\) bereit/);
  assert.doesNotMatch(setupd,/1\.7\.0/);
  assert.match(setupd,/Jetzt neu starten/);
  // Nach dem Wechsel heißt es „Neue Fassung ist aktiv“, solange die Version gleich bleibt.
  api.UPD.applying = false; t.swListeners.controllerchange();
  assert.match(t.banner.innerHTML,/Neue Fassung ist aktiv/);
  assert.doesNotMatch(t.banner.innerHTML,/Neue Version/);
  api.UPD.active = false;
  t.fail(true); assert.equal((await api.updCheck(true)).state,"fehler"); t.fail(false);

  // Ein geänderter Editor blockiert das Neuladen.
  ctx.GW_EDITOR.active={area:{value:"geändert"},initial:"geladen"};
  assert.equal((await api.updApply()).state,"ungespeichert"); assert.equal(t.counts().reloads,0);
  ctx.GW_EDITOR.active=null;

  // Vor dem Neuladen wird die Outbox versucht; offline verbliebene Einträge bleiben mit verständlicher Rückfrage erhalten.
  t.items([{id:1}]); assert.equal((await api.updApply()).state,"neu laden"); assert.equal(t.counts().flushes,1); assert.equal(t.counts().reloads,1);
  t.setReload(0); t.items([{id:2}]); ctx.GW_PORTS.outbox.flush=async()=>{};
  assert.equal((await api.updApply()).state,"neu laden"); assert.match(t.counts().asks[0],/bleiben.*Outbox.*später hochgeladen/);

  // Ein wartender Worker bekommt erst beim Bestätigen SKIP_WAITING; nach controllerchange wird der Tab geladen.
  t.setReload(0); let posted=null; t.registration.waiting={postMessage:m=>{posted=m;}}; api.UPD.registration=t.registration;
  const applying=api.updApply(); await new Promise(resolve=>setImmediate(resolve)); assert.deepEqual(JSON.parse(JSON.stringify(posted)),{type:"SKIP_WAITING"});
  t.swListeners.controllerchange(); await applying; assert.equal(t.counts().reloads,1);
  t.registration.waiting=null; t.setReload(0); assert.equal((await api.updApply()).state,"neu laden"); assert.equal(t.counts().reloads,1);

  // Zurücksetzen entfernt nur GhostWriter-Hüllen-Caches und Registrierungen aus dem App-Pfad.
  const appReg={scope:"https://app.example/app/",gone:false,unregister:async function(){this.gone=true;}}, otherReg={scope:"https://app.example/other/",gone:false,unregister:async function(){this.gone=true;}};
  ctx.caches.names=["gw-web-a","transformers-cache","other"];
  ctx.navigator.serviceWorker.getRegistrations=async()=>[appReg,otherReg];
  await api.updResetShell(false);
  assert.deepEqual(ctx.caches.names,["transformers-cache","other"]); assert.equal(appReg.gone,true); assert.equal(otherReg.gone,false);

  // updatefound zeigt nach Installation einen Hinweis, wenn die Seite bereits kontrolliert wird.
  let stateChange; const worker={state:"installing",addEventListener:(n,fn)=>{stateChange=fn;}};
  const reg={waiting:null,installing:worker,update:async()=>{},addEventListener:(n,fn)=>{t.regListeners[n]=fn;}};
  api.updWatch(reg); t.regListeners.updatefound(); worker.state="installed"; t.setData({version:"1.7.1",build:"other"}); stateChange();
  await new Promise(resolve=>setImmediate(resolve)); assert.equal(api.UPD.ready,true);
  console.log("update.test.cjs: ok");
})().catch(e=>{console.error(e);process.exit(1);});

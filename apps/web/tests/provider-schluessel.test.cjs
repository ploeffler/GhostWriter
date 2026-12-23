// #1732: Einstellungen, Anzeigen und echte Adapter lesen dieselbe Geräteablage.
"use strict";
const assert = require("node:assert/strict");
const harness = require("./harness-web.cjs");
const SPECS = [
  {id:"anthropic", name:"ANTHROPIC_API_KEY", old:"gw_anthropic_key", read:"gwAnthropicKey", write:"gwAnthropicKeyWrite", header:"x-api-key"},
  {id:"google", name:"GEMINI_API_KEY", old:"gw_google_key", read:"gwGoogleKey", write:"gwGoogleKeyWrite", header:"x-goog-api-key"},
  {id:"openai", name:"OPENAI_API_KEY", old:"gw_openai_key", read:"gwOpenaiKey", write:"gwOpenaiKeyWrite", header:"authorization"}
];
const KEY = "test-nur-attrappe-gemeinsamer-schluessel", OLD = "test-nur-attrappe-alter-schluessel";
function make(stored, opts){
  opts = opts || {};
  const mem = new Map(Object.entries(stored || {})), calls = [];
  const ctx = {
    S:{}, GW_PORTS:{}, plainError:(error_class,message) => ({code:"ai_lauf",error_class,message}), console, AbortController, setTimeout, clearTimeout, confirm:() => true,
    store:{get:k => mem.has(k) ? mem.get(k) : null, set:(k,v) => {
      if (opts.failShared && k === "gw.ki.keys") throw new Error("Gemeinsamer Speicher gesperrt");
      if (opts.failOld && k !== "gw.ki.keys") throw new Error("Speicher gesperrt"); mem.set(k,String(v));
    }},
    esc:s => String(s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/"/g,"&quot;"),
    $:() => null, document:{addEventListener(){},getElementById:() => null}, window:{scrollTo(){}}, navigator:{},
    settingsView(){}, librarySettingsView(){},
    fetch:async (url,init) => {
      calls.push({url,init});
      const payload = url.includes("googleapis") ? {candidates:[{content:{parts:[{text:"bereit"}]},finishReason:"STOP"}]} :
        url.includes("anthropic") ? {id:"msg_test",content:[{type:"text",text:"bereit"}],stop_reason:"end_turn"} :
        {id:"resp_test",status:"completed",output:[{type:"message",content:[{type:"output_text",text:"bereit"}]}]};
      return {ok:true,status:200,json:async () => payload};
    }
  };
  harness.settings(ctx,"kiKeyValue,kiKeySet,kiKeyWrite,kiAccessStatus,kiWhoState,kiZugangBody,GW_EXECUTORS,gwExecutorMake,gwExecutorWrap,gwKiKey,gwKiKeyWrite,gwAnthropicKey,gwAnthropicKeyWrite,gwGoogleKey,gwGoogleKeyWrite,gwOpenaiKey,gwOpenaiKeyWrite",null,["ai/google-web.js","ai/openai-web.js"]);
  ctx.api.GW_EXECUTORS.register("anthropic",ctx.gwAnthropicExecutor);
  if (opts.noStore) ctx.store=undefined;
  return {api:ctx.api,ctx,mem,calls};
}
(async () => {
  for (const spec of SPECS){
    // Gemeinsamer Settings-Schlüssel und altes Feld erreichen dieselbe echte Vorprüfung/HTTP-Anfrage.
    for (const stored of [{"gw.ki.keys":JSON.stringify({[spec.name]:KEY})},{[spec.old]:KEY}]){
      const t=make(stored);
      assert.equal(t.api[spec.read](),KEY,spec.id+": beide Speicherwege bleiben lesbar");
      assert.equal(t.api.kiKeySet(spec.name),true,spec.id+": Anzeige stimmt mit Lauf überein");
      assert.equal(t.api.kiAccessStatus({id:spec.id,key_name:spec.name,enabled:true}).tone,"ok");
      const executor=t.api.gwExecutorWrap(t.api.gwExecutorMake(spec.id));
      await executor.start("Ein Satz.",{art:"chat"});
      assert.equal(t.calls.length,1,spec.id+": echter Adapter wurde erreicht");
      const got=t.calls[0].init.headers[spec.header];
      assert.equal(got,spec.id==="openai" ? "Bearer "+KEY : KEY);
      assert.equal(t.calls[0].init.body.includes(KEY),false,"kein Schlüssel im Anfragetext");
    }
    let t=make({"gw.ki.keys":JSON.stringify({[spec.name]:KEY,UNRELATED_API_KEY:"bleibt"}),[spec.old]:OLD});
    assert.equal(t.api[spec.read](),KEY,spec.id+": gemeinsame Quelle hat Vorrang");
    t.api.kiKeyWrite(spec.name,"");
    assert.equal(t.api[spec.read](),"",spec.id+": Löschen in Einstellungen sperrt Adapter");
    assert.equal(t.api.kiKeySet(spec.name),false);
    assert.equal(t.mem.get(spec.old),"");
    assert.equal(JSON.parse(t.mem.get("gw.ki.keys")).UNRELATED_API_KEY,"bleibt");
    await assert.rejects(() => t.api.gwExecutorWrap(t.api.gwExecutorMake(spec.id)).start("x",{art:"chat"}));
    assert.equal(t.calls.length,0,"ohne Schlüssel kein HTTP-Aufruf");
    assert.equal(t.api[spec.write](" "+KEY+" "),true);
    assert.equal(t.api.kiKeyValue(spec.name),KEY,"Adapter-Schreibweg erreicht Anzeige");
    assert.equal(t.mem.get(spec.old),"","Schreiben nur in gemeinsamer Ablage");
    assert.equal(t.api[spec.write](""),false);
    assert.equal(t.api.kiKeySet(spec.name),false);
    // Auch nach Wiederladen kein Wiederauferstehen, selbst wenn altes Feld nicht bereinigt werden konnte.
    t=make({[spec.old]:OLD},{failOld:true});
    t.api.kiKeyWrite(spec.name,"");
    const reloaded=make(Object.fromEntries(t.mem));
    assert.equal(reloaded.api[spec.read](),"",spec.id+": ausdrückliches Leer bleibt nach Neustart verbindlich");
    assert.equal(reloaded.api.kiKeySet(spec.name),false);
    const fail=make({[spec.old]:OLD},{failShared:true});
    assert.equal(fail.api[spec.write](""),false);
    assert.equal(fail.mem.get(spec.old),OLD,"bei gescheitertem gemeinsamen Schreiben bleibt bestehender Schlüssel erhalten");
    assert.equal(fail.api[spec.read](),OLD);
    // Leere/ungültige gemeinsame Einträge gelten niemals als Erlaubnis für einen alten Schlüssel.
    for (const val of ["",null,7]) assert.equal(make({[spec.old]:OLD,"gw.ki.keys":JSON.stringify({[spec.name]:val})}).api[spec.read](),"");
    // Beschädigte ganze Map: bestehender alter Schlüssel bleibt Rückfall, kein Absturz.
    assert.equal(make({[spec.old]:OLD,"gw.ki.keys":"{"}).api[spec.read](),OLD);
    assert.equal(make({}, {noStore:true}).api[spec.read](),"");
  }
  // Claude-Sonderkarte und generische Zeile zeigen dieselbe Ablage, niemals den Wert selbst.
  const t=make({"gw.ki.keys":JSON.stringify({ANTHROPIC_API_KEY:KEY})});
  assert.match(t.api.kiZugangBody(),/gespeichert/);
  assert.equal(t.api.kiZugangBody().includes(KEY),false);
  // #1868: Ein alter Kurzname bleibt lesbar, und ein Feld schreibt den KEY_NAME der Verbindung.
  for (const spec of SPECS){
    let kurz=make({"gw.ki.keys":JSON.stringify({[spec.id]:KEY})});
    assert.equal(kurz.api.kiKeyValue(spec.id),KEY,spec.id+": alter Kurzname bleibt lesbar");
    assert.equal(kurz.api[spec.read](),KEY,spec.id+": Adapter liest den Kurznamen");
    assert.equal(kurz.api.kiAccessStatus({id:spec.id,key_name:spec.name,enabled:true}).tone,"ok");
    kurz.api.kiKeyWrite(spec.id,"");
    const rest=JSON.parse(kurz.mem.get("gw.ki.keys"));
    assert.equal(rest[spec.id],undefined,spec.id+": Löschen entfernt den Kurznamen");
    assert.equal(kurz.api[spec.read](),"",spec.id+": nach dem Löschen kein Wiederauferstehen");
    let feld=make({});
    assert.equal(feld.api.kiKeyWrite(spec.id,KEY),true);
    assert.equal(JSON.parse(feld.mem.get("gw.ki.keys"))[spec.name],KEY,spec.id+": ein Feld schreibt den gemeinsamen Namen");
    assert.equal(JSON.parse(feld.mem.get("gw.ki.keys"))[spec.id],undefined,spec.id+": kein zweiter Kurzname");
  }
  console.log("provider-schluessel.test.cjs: gemeinsame Quelle, Rückfall, Anzeigen, echte Adapter und Löschung grün");
})().catch(e => { console.error(e); process.exitCode=1; });

// Bibliothek-Einstellungen (#1297): Assistenten-Profil, providers.yml und ghostwriter-plugins.yml.
// Aufruf: node apps/web/tests/bibliothek-einstellungen.test.cjs
"use strict";
const assert = require("node:assert/strict");
const harness = require("./harness-web.cjs");

function make(o){
  o = o || {};
  const files = Object.assign({
    "ai.yml": "ai:\n  default_provider: anthropic\n  default_model: claude-x\n",
    "assistant.yml": "format: 1\nrepo: o/r\nskill: a-auf-r\ngit:\n  name: A\n  email: a@b.c\nvoice:\n  text: Stimme\n",
    "providers.yml": "version: \"1.0\"\nproviders:\n  anthropic:\n    kind: llm\n",
    "ghostwriter-plugins.yml": "plugins: {}\n",
    "schemas/assistant.schema.json": JSON.stringify({type:"object"})
  }, o.files || {});
  const calls = [], mem = new Map(Object.entries(o.store || {})), app = {innerHTML:""};
  const elements = Object.assign({}, o.elements || {});
  const yaml = o.yaml || {
    load: t => {
      const s = String(t || "").trim();
      if (!s) return null;
      if (s.startsWith("{")) return JSON.parse(s);
      return {format:1, repo:"o/r", skill:"a-auf-r", git:{name:"A", email:"a@b.c"}, voice:{text:"Stimme"}};
    },
    dump: v => JSON.stringify(v)
  };
  const ctx = {
    S: o.S || {owner:"o", repo:"r", lib:{books:[{}]}, cfg:{ai_providers:{}}},
    SET: {aiLib:{}, assistant:{}},
    store: {get:k => (mem.has(k) ? mem.get(k) : null), set:(k,v) => mem.set(k, String(v))},
    esc: s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;"),
    $: id => id === "app" ? app : (elements[id] || null),
    document: {addEventListener(){}, createElement:() => ({style:{}, innerHTML:"", attrs:{}, setAttribute(k, v){ this.attrs[k] = v; }}), getElementById:() => null},
    window: {scrollTo(){}, jsyaml:yaml},
    GW_PORTS: {}, console, confirm: () => (o.confirm !== false),
    getFile: async path => { if (!(path in files)) throw {status:404, code:"http_404"}; return {text:files[path]}; },
    defaultBranch: async () => "main",
    needWrite(){},
    changed: (next, old) => Object.entries(next).filter(([p, c]) => c !== old[p]).map(([path, content]) => ({path, content})),
    commitDefault: async (diff, message, action) => calls.push({diff, message, action}),
    psCheck: (sc, v, p, out) => {},
    busy(){}, crumbs(){}, msgBox: () => "", errText: e => (e && e.message) || String(e)
  };
  harness.settings(ctx, "libAssistantCard, libFileCard, libSkillSlug, libAssistantSave, libFileSave, librarySettingsView, librarySettingsButton, SET, S");
  return {ctx, api:ctx.api, calls, app, elements, files};
}

(async () => {
  const {api, app} = make();
  assert.equal(api.libSkillSlug(), "autor-auf-r");
  const card = api.libAssistantCard();
  assert.match(card, /Assistenten-Profil/);
  assert.match(card, /id="lib-a-git-name"/);
  assert.match(card, /id="lib-a-voice"/);
  assert.match(card, /data-act="lib-assistant-save"/);

  await api.librarySettingsView();
  assert.match(app.innerHTML, /KI-Standard|KI-Verbindung \(Bibliothek\)/);
  assert.match(app.innerHTML, /Schlüssel im Browser/);
  assert.match(app.innerHTML, /data-ki-key-field="claude"/, "Claude hat ein eigenes Feld (#1868)");
  assert.match(app.innerHTML, /data-act="set-ki-key-save"/);
  assert.match(app.innerHTML, /Assistenten-Profil/);
  assert.match(app.innerHTML, /Verbindungen und Preise/);
  assert.match(app.innerHTML, /Plugin-Quelle und Stand/);
  assert.match(app.innerHTML, /id="lib-file-providers"/);
  assert.match(app.innerHTML, /id="lib-file-plugins"/);

  const save = make({elements:{
    "lib-a-git-name":{value:"A"}, "lib-a-git-email":{value:"a@b.c"},
    "lib-a-author":{value:"Autor"}, "lib-a-skill":{value:"a-auf-r"},
    "lib-a-voice":{value:"Stimme"}, "lib-a-perspective":{value:"ich"},
    "lib-a-tense":{value:"Präteritum"}, "lib-a-address":{value:"du"},
    "lib-a-register":{value:"neutral"}, "lib-a-tone":{value:"leise, klar"},
    "lib-a-features":{value:"Bild\nSatz"},
    "lib-a-display":{value:"erweitert"}, "lib-a-answers":{value:"erweitert"},
    "lib-a-work-modes":{value:"auto"}, "lib-a-answer-backup":{value:"hintergrund"},
    "lib-a-interface":{value:"de"}, "lib-a-series-confirm":{checked:true}
  }});
  await save.api.libAssistantSave();
  assert.equal(save.calls.length, 1);
  assert.equal(save.calls[0].action, "assistant.profile.save");
  assert.match(save.calls[0].diff[0].content, /"series_create":false/);

  const file = make({elements:{"lib-file-providers":{value:'{"version":"2.0","providers":{}}'}}});
  await file.api.libFileSave("providers");
  assert.equal(file.calls[0].action, "project.providers.update");
  assert.match(file.calls[0].diff[0].content, /"version":"2.0"/);

  const bad = make({yaml:{load:() => { throw new Error("kaputt"); }, dump:v => JSON.stringify(v)},
    elements:{"lib-file-providers":{value:"x"}}});
  await assert.rejects(() => bad.api.libFileSave("providers"), e => /kein gültiges YAML/.test(e && e.message));

  // „Bibliothek-Einstellungen“ steht im Kopf des Regal-Rahmens, nicht in einer Leiste außerhalb (#1385)
  function headFake(){
    const kids = [], head = {children:kids,
      querySelector: sel => sel === "#gw-data" ? kids.find(k => k.attrs && k.attrs.id === "gw-data")
        : sel === '[data-act="library-settings-open"]' ? kids.find(k => k.attrs && k.attrs["data-act"] === "library-settings-open") : null,
      appendChild: el => { kids.push(el); return el; },
      insertBefore: (el, ref) => { const i = kids.indexOf(ref); kids.splice(i < 0 ? kids.length : i, 0, el); return el; }};
    kids.push({attrs:{id:"gw-data"}});
    return head;
  }
  const head = headFake(), frame = {querySelector: sel => sel === "[data-gw-head]" ? head : null};
  const regalRoot = {querySelector: sel => sel === "#gw-regal" ? frame : null};
  const regal = make();
  regal.api.librarySettingsButton(regalRoot);
  const btn = head.children[0];
  assert.equal(btn.className, "gw-regal-btn gw-regal-settings");
  assert.equal(btn.attrs["data-act"], "library-settings-open");
  assert.equal(btn.attrs["aria-label"], "Bibliothek-Einstellungen");
  assert.equal(btn.attrs.title, "Bibliothek-Einstellungen");
  assert.equal(btn.attrs.type, "button");
  assert.match(btn.innerHTML, /ti-settings/);
  assert.equal(head.children.length, 2, "kein zweiter Knopf und keine Leiste daneben");
  regal.api.librarySettingsButton(regalRoot);
  assert.equal(head.children.length, 2, "zweiter Aufruf legt nichts doppelt an");

  const ohneRahmen = make();
  ohneRahmen.api.librarySettingsButton({querySelector: () => null});
  assert.equal(ohneRahmen.ctx.document.getElementById("gw-regal"), null, "ohne Regal passiert nichts");

  console.log("bibliothek-einstellungen.test.cjs: ok");
})().catch(e => { console.error(e); process.exit(1); });

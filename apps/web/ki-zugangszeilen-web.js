/* ---------- KI-Zugangszeilen für Bibliothek, Serie und Buch (#1440, Q346) ----------
   Dieselbe Zeile je Ebene: Verbindung, Modell, KEY_NAME, Chef und Status – beim eigenen Server steht die URL in
   derselben Zeile. Die Bibliothek ist die Basis (ai.yml → ai.accesses). Die Serie überschreibt einzelne Felder
   (series/<id>/series.yml → ai.accesses, ai.default_provider, #1440): fehlt ein Schlüssel, gilt die Bibliothek;
   steht er ausdrücklich leer (oder enabled:false), gilt „nichts“. Das Buch zeigt dieselben Zeilen mit Herkunft,
   überschreibt aber wie bisher nur Verbindung und Modell (ghostwriter.yml → ai_providers.default).
   Aufgelöst wird feldweise: eigener Wert (auch leer) vor geerbtem vor der Vorgabe des Zugangs. */
const KIZ_FELDER = ["enabled", "model", "key_name", "base_url", "boss"];
function kizHat(o, k){ return !!o && Object.prototype.hasOwnProperty.call(o, k); }
/* Vorgabe einer Verbindung, wenn keine Ebene etwas sagt. */
function kizVorgabe(def, f){
  if (f === "enabled" || f === "boss") return false;
  if (f === "key_name") return String(def.key_name || "");
  if (f === "base_url") return String(def.base_url || "");
  if (f === "model") return String(def.model || "");
  return "";
}
/* Eine Zeile: eigenes Feld (auch leer) vor geerbtem vor Vorgabe; `origin` nennt je Feld die Herkunft. */
function kizReihe(def, eigen, geerbt){
  eigen = eigen || {}; geerbt = geerbt || {};
  const out = {id:def.id, name:def.name, origin:{}, eigen};
  for (const f of KIZ_FELDER){
    if (kizHat(eigen, f)){ out[f] = eigen[f]; out.origin[f] = "own"; }
    else if (kizHat(geerbt, f)){ out[f] = geerbt[f]; out.origin[f] = "inherit"; }
    else { out[f] = kizVorgabe(def, f); out.origin[f] = "default"; }
  }
  return out;
}
function kizReihen(defs, eigen, geerbt){
  const out = {};
  for (const def of defs || []) out[def.id] = kizReihe(def, (eigen || {})[def.id] || {}, (geerbt || {})[def.id] || {});
  return out;
}
/* Wirksame Zeilen im Buch-Kontext: Buch vor Serie vor Bibliothek, feldweise. */
function kizEbene(o){
  o = o || {};
  const defs = o.defs || [], lib = kizReihen(defs, o.lib || {}, {}), ser = kizReihen(defs, o.serie || {}, lib);
  return kizReihen(defs, o.buch || {}, ser);
}
/* Die Verbindung, die wirklich antwortet: Chef, sonst die erste eingeschaltete. */
function kizWirksam(reihen, defs){
  const list = (defs || []).map(d => reihen[d.id]).filter(Boolean), on = list.filter(r => r.enabled);
  const chef = on.find(r => r.boss) || on[0] || null;
  return chef ? {id:chef.id, name:chef.name, model:String(chef.model || ""), base_url:String(chef.base_url || ""),
    key_name:String(chef.key_name || ""), origin:chef.origin} : null;
}
function kizHerkunftText(o, level){
  if (o === "inherit") return level === "book" ? "aus Serie oder Bibliothek" : "aus Bibliothek";
  if (o === "own") return level === "library" ? "hier gesetzt" : "hier überschrieben";
  return "Vorgabe";
}
function kizText(v){ return v === "" || v == null ? '<span class="dim">–</span>' : esc(String(v)); }
/* Eine Tabelle für alle drei Ebenen. `level`: library (Basis, an/aus) | series (erben/an/aus) | book (Anzeige).
   `prefix` bestimmt die Feldkennungen (Vorgabe kiz), `models` die geholten Modellnamen, `status(zeile)` liefert Punkt und Text. */
function kizTabelle(o){
  o = o || {};
  const level = o.level || "library", defs = o.defs || [], eigen = o.eigen || {}, geerbt = o.geerbt || {}, pre = o.prefix || "kiz";
  const sperre = o.sperre ? " disabled" : "", models = o.models || {};
  const rows = defs.map(def => {
    const own = eigen[def.id] || {}, r = kizReihe(def, own, geerbt[def.id] || {});
    const hinweis = f => r.origin[f] === "inherit" && level !== "library" ? `<div class="dim">${esc(kizHerkunftText(r.origin[f], level))}: ${kizText(r[f])}</div>` : "";
    const steuerung = level === "library"
      ? `<label style="display:block;font-size:var(--font-13)"><input type="checkbox" id="${pre}-on-${def.id}"${r.enabled ? " checked" : ""}${sperre}> ${esc(def.name)}</label>`
      : level === "series"
      ? `<label style="display:block;font-size:var(--font-13)">${esc(def.name)}<select id="${pre}-on-${def.id}" style="display:block;width:100%;margin-top:4px"${sperre}>
          <option value=""${kizHat(own, "enabled") ? "" : " selected"}>erben (${r.enabled ? "an" : "aus"})</option>
          <option value="an"${own.enabled === true ? " selected" : ""}>an</option>
          <option value="aus"${own.enabled === false ? " selected" : ""}>aus</option></select></label>`
      : `<div style="font-size:var(--font-13)">${esc(def.name)}<div class="dim">${r.enabled ? "an" : "aus"} · ${esc(kizHerkunftText(r.origin.enabled, level))}</div></div>`;
    const modell = level === "book"
      ? `${kizText(r.model)}<div class="dim">${esc(kizHerkunftText(r.origin.model, level))}</div>`
      : `<input id="${pre}-model-${def.id}" type="text" list="${pre}-models-${def.id}" value="${esc(kizHat(own, "model") ? own.model : "")}" placeholder="${esc(r.origin.model === "inherit" ? r.model : "Modellname")}" style="width:100%"${sperre}><datalist id="${pre}-models-${def.id}">${((models[def.id] || [])).map(m => `<option value="${esc(m)}">`).join("")}</datalist>${hinweis("model")}`;
    /* Die URL des eigenen Servers steht in derselben Zeile wie sein Modell (#1440). Die Meldung zu „Modelle holen“
       gehört zur Verbindung, nicht unter die ganze Tabelle (#1362). */
    const url = level === "book"
      ? (def.id !== "local" ? "" : `<div style="margin-top:4px">${kizText(r.base_url)}<div class="dim">${esc(kizHerkunftText(r.origin.base_url, level))}</div></div>`)
      : `<div class="row" style="gap:6px;margin-top:4px">${def.id === "local" ? `<input id="${pre}-url-${def.id}" type="url" value="${esc(kizHat(own, "base_url") ? own.base_url : "")}" placeholder="${esc(r.origin.base_url === "inherit" ? r.base_url : KI_SRV_DEFAULT)}" style="min-width:180px"${sperre}>` : ""}<button class="btn" data-act="ki-access-models" data-id="${def.id}"${sperre}>Modelle holen</button></div><div class="dim" id="${pre}-msg-${def.id}" role="status"></div>${def.id === "local" ? hinweis("base_url") : ""}`;
    const key = level === "book"
      ? `${kizText(r.key_name)}<div class="dim">${esc(kizHerkunftText(r.origin.key_name, level))}</div>`
      : `<input id="${pre}-key-${def.id}" type="text" value="${esc(kizHat(own, "key_name") ? own.key_name : "")}" placeholder="${esc(r.origin.key_name === "inherit" ? r.key_name : "KEY_NAME")}" style="width:100%"${sperre}>${hinweis("key_name")}`;
    const chef = level === "book"
      ? `${r.boss ? "Chef" : '<span class="dim">–</span>'}<div class="dim">${esc(kizHerkunftText(r.origin.boss, level))}</div>`
      : `<label style="display:block;font-size:var(--font-13)"><input type="checkbox" id="${pre}-boss-${def.id}"${r.boss ? " checked" : ""}${sperre}> Chef</label>`;
    const st = typeof o.status === "function" ? o.status(r) : null;
    const status = st ? `<span style="color:${st.tone === "ok" ? "var(--status-ki-ok)" : st.tone === "warn" ? "var(--text-danger-strong)" : "var(--status-ki-idle)"}">●</span> <span class="dim">${esc(st.text)}</span>` : "";
    return `<tr><td>${steuerung}</td><td>${modell}${url}</td><td>${key}</td><td>${chef}</td><td>${status}</td></tr>`;
  }).join("");
  /* Denkmodus-Hinweis beim eigenen Server (#1391): über die OpenAI-Schnittstelle lässt er sich hier nicht abschalten. */
  const denk = defs.some(d => d.id === "local")
    ? `<p class="dim" style="margin:6px 0 0">Modelle mit Denkmodus (etwa <code>qwen3</code>) antworten mit eingeschaltetem Denken und brauchen ein Vielfaches an Zeit. Abschalten geht hier nicht: lege im Server ein Modell mit <code>think: false</code> an und trage seinen Namen ein (#1391).</p>`
    : "";
  return `<table class="kv"><tr><td class="dim">Verbindung</td><td class="dim">Modell${defs.some(d => d.id === "local") ? " · URL des eigenen Servers" : ""}</td><td class="dim">KEY_NAME</td><td class="dim">Chef</td><td class="dim">Status</td></tr>${rows}</table>${denk}`;
}
/* Eingaben lesen: nur gesetzte Felder kommen zurück (fehlt = erben). `leser(id)` liefert Wert bzw. checked. */
function kizWerte(o){
  o = o || {};
  const level = o.level || "library", pre = o.prefix || "kiz", leser = o.leser || (() => ""), geerbt = o.geerbt || {}, out = {};
  for (const def of o.defs || []){
    const on = leser(pre + "-on-" + def.id), row = {};
    if (level === "library") row.enabled = !!on;
    else if (on === "an") row.enabled = true; else if (on === "aus") row.enabled = false;
    const model = String(leser(pre + "-model-" + def.id) || "").trim(); if (model) row.model = model;
    const key = String(leser(pre + "-key-" + def.id) || "").trim().toUpperCase(); if (key) row.key_name = key;
    const url = String(leser(pre + "-url-" + def.id) || "").trim(); if (url) row.base_url = url;
    /* Chef nur schreiben, wenn er sich ändert; die Bibliothek schreibt ihn immer. */
    const geerbtChef = (geerbt[def.id] || {}).boss === true, eigenerChef = !!leser(pre + "-boss-" + def.id);
    if (level === "library") row.boss = eigenerChef;
    else if (eigenerChef && !geerbtChef) row.boss = true;
    else if (!eigenerChef && geerbtChef) row.boss = false;
    out[def.id] = row;
  }
  return out;
}
/* Der ai-Block einer Serie: nur die überschriebenen Zugänge, `default_provider` nur bei eigener Wahl. */
function kizBlock(defs, werte, geerbt){
  const accesses = {}, out = {accesses};
  for (const def of defs || []){ const w = (werte || {})[def.id] || {}; if (Object.keys(w).length) accesses[def.id] = w; }
  /* Chef nur schreiben, wenn die Serie selbst einen anderen wählt; sonst gilt der geerbte. */
  const gewaehlt = (defs || []).find(d => ((werte || {})[d.id] || {}).boss === true), ererbt = kizWirksam(geerbt || {}, defs);
  if (gewaehlt && (!ererbt || ererbt.id !== gewaehlt.id)) out.default_provider = gewaehlt.id;
  return out;
}

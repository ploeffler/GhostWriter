/* ---------- KI-Verbindungen als Liste für Bibliothek, Serie und Buch (#1440 Q346, #1709 A2) ----------
   Dieselben Zeilen je Ebene: Verbindung, Modell, KEY_NAME, Position und Status – bei OpenAI-kompatiblen
   Verbindungen steht die Adresse in derselben Zeile. Die Bibliothek ist die Basis (ai.yml → ai.accesses,
   Schlüssel = Kennung der Verbindung). Die Serie überschreibt einzelne Felder (series/<id>/series.yml →
   ai.accesses): fehlt ein Schlüssel, gilt die Bibliothek; ausdrücklich leer (oder enabled:false) heißt „nichts“.
   Das Buch zeigt dieselben Zeilen mit Herkunft, überschreibt aber wie bisher nur Verbindung und Modell
   (ghostwriter.yml → ai_providers.default). Aufgelöst wird feldweise: eigener Wert (auch leer) vor geerbtem
   vor der Vorgabe der Verbindung. Position 1 wird zuerst versucht; `boss` bleibt als Altform in der Datei. */
const KIZ_FELDER = ["enabled", "model", "key_name", "base_url", "boss", "limit_runs", "limit_eur"];
function kizHat(o, k){ return !!o && Object.prototype.hasOwnProperty.call(o, k); }
/* Art einer Zeile: steht in der Liste (`type`); alte Aufrufer ohne Art erkennen sie an der Kennung (#1709). */
const KIZ_ARTEN = ["openhands", "anthropic", "google", "openai"];
function kizArt(def){
  const t = String((def && def.type) || ""), id = String((def && def.id) || "");
  if (t) return t;
  if (KIZ_ARTEN.includes(id)) return id;
  return "openai_compatible";
}
/* Vorgabe einer Verbindung, wenn keine Ebene etwas sagt. */
function kizVorgabe(def, f){
  if (f === "enabled" || f === "boss") return false;
  if (f === "key_name") return String(def.key_name || "");
  if (f === "base_url") return String(def.base_url || "");
  if (f === "model") return String(def.model || "");
  if (f === "limit_runs" || f === "limit_eur") return null;
  return "";
}
/* Eine Zeile: eigenes Feld (auch leer) vor geerbtem vor Vorgabe; `origin` nennt je Feld die Herkunft.
   Art und Position gehören zur Verbindung selbst und werden nicht je Ebene vererbt. */
function kizReihe(def, eigen, geerbt){
  eigen = eigen || {}; geerbt = geerbt || {};
  const out = {id:def.id, name:def.name, type:kizArt(def), once:!!def.once, deletable:def.deletable === true,
    platz:Number(def.platz || def.position || 0), origin:{}, eigen};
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
/* Die Verbindung, die wirklich antwortet: die eingeschaltete mit der kleinsten Position (#1709). */
function kizWirksam(reihen, defs){
  const list = (defs || []).map((d, i) => {
    const r = reihen[d.id];
    return r ? Object.assign({}, r, {platz:Number(d.platz || d.position || r.platz || i + 1)}) : null;
  }).filter(r => r && r.enabled).sort((a, b) => a.platz - b.platz);
  const first = list[0];
  return first ? {id:first.id, name:first.name, type:first.type, model:String(first.model || ""), base_url:String(first.base_url || ""),
    key_name:String(first.key_name || ""), origin:first.origin} : null;
}
function kizHerkunftText(o, level){
  if (o === "inherit") return level === "book" ? "aus Serie oder Bibliothek" : "aus Bibliothek";
  if (o === "own") return level === "library" ? "hier gesetzt" : "hier überschrieben";
  return "Vorgabe";
}
function kizText(v){ return v === "" || v == null ? '<span class="dim">–</span>' : esc(String(v)); }
/* Eine Tabelle für alle drei Ebenen. `level`: library (Basis, an/aus, Position, anlegen/löschen) |
   series (erben/an/aus) | book (Anzeige). `prefix` bestimmt die Feldkennungen (Vorgabe kiz), `models` die
   geholten Modellnamen je Verbindung, `status(zeile)` liefert Punkt und Text. Jede Zeile trägt zusätzlich
   `id="<prefix>-row-<Kennung>"` als Sprungziel aus der Übersicht (#1815). */
function kizTabelle(o){
  o = o || {};
  const level = o.level || "library", defs = o.defs || [], eigen = o.eigen || {}, geerbt = o.geerbt || {}, pre = o.prefix || "kiz";
  const sperre = o.sperre ? " disabled" : "", models = o.models || {};
  const rows = defs.map((def, i) => {
    const own = eigen[def.id] || {}, r = kizReihe(def, own, geerbt[def.id] || {});
    const kompat = r.type === "openai_compatible", platz = Number(def.platz || def.position || i + 1);
    const hinweis = f => r.origin[f] === "inherit" && level !== "library" ? `<div class="dim">${esc(kizHerkunftText(r.origin[f], level))}: ${kizText(r[f])}</div>` : "";
    const art = kompat ? `<div class="dim">OpenAI-kompatibel</div>` : "";
    /* Hinweis des Anbieters, etwa Googles Empfehlung serverseitiger Schlüssel (#1713). */
    const ratschlag = def.hint && level === "library" ? `<div class="dim">${esc(def.hint)}</div>` : "";
    const steuerung = level === "library"
      ? `<label style="display:block;font-size:var(--font-13)"><input type="checkbox" id="${pre}-on-${def.id}"${r.enabled ? " checked" : ""}${sperre}> ${esc(r.name)}</label>${art}`
        + (kompat ? `<input id="${pre}-name-${def.id}" type="text" value="${esc(r.name)}" placeholder="Name der Verbindung" style="width:100%;margin-top:4px"${sperre}>` : "")
        + (r.deletable ? `<button class="btn" data-act="ki-access-del" data-id="${esc(def.id)}" style="margin-top:4px"${sperre}>Löschen</button>` : "") + ratschlag
      : level === "series"
      ? `<label style="display:block;font-size:var(--font-13)">${esc(r.name)}<select id="${pre}-on-${def.id}" style="display:block;width:100%;margin-top:4px"${sperre}>
          <option value=""${kizHat(own, "enabled") ? "" : " selected"}>erben (${r.enabled ? "an" : "aus"})</option>
          <option value="an"${own.enabled === true ? " selected" : ""}>an</option>
          <option value="aus"${own.enabled === false ? " selected" : ""}>aus</option></select></label>${art}`
      : `<div style="font-size:var(--font-13)">${esc(r.name)}<div class="dim">${r.enabled ? "an" : "aus"} · ${esc(kizHerkunftText(r.origin.enabled, level))}</div>${art}</div>`;
    const modell = level === "book"
      ? `${kizText(r.model)}<div class="dim">${esc(kizHerkunftText(r.origin.model, level))}</div>`
      : `<input id="${pre}-model-${def.id}" type="text" list="${pre}-models-${def.id}" value="${esc(kizHat(own, "model") ? own.model : "")}" placeholder="${esc(r.origin.model === "inherit" ? r.model : "Modellname")}" style="width:100%"${sperre}><datalist id="${pre}-models-${def.id}">${((models[def.id] || [])).map(m => `<option value="${esc(m)}">`).join("")}</datalist>${hinweis("model")}`;
    /* Die Adresse einer OpenAI-kompatiblen Verbindung steht in derselben Zeile wie ihr Modell (#1440).
       Die Meldung zu „Modelle holen“ gehört zur Verbindung, nicht unter die ganze Tabelle (#1362). */
    const url = level === "book"
      ? (kompat ? `<div style="margin-top:4px">${kizText(r.base_url)}<div class="dim">${esc(kizHerkunftText(r.origin.base_url, level))}</div></div>` : "")
      : `<div class="row" style="gap:6px;margin-top:4px">${kompat ? `<input id="${pre}-url-${def.id}" type="url" value="${esc(kizHat(own, "base_url") ? own.base_url : "")}" placeholder="${esc(r.origin.base_url === "inherit" ? r.base_url : KI_SRV_DEFAULT)}" style="min-width:180px"${sperre}>` : ""}<button class="btn" data-act="ki-access-models" data-id="${esc(def.id)}"${sperre}>Modelle holen</button></div><div class="dim" id="${pre}-msg-${def.id}" role="status"></div>${kompat ? hinweis("base_url") : ""}`;
    const key = level === "book"
      ? `${kizText(r.key_name)}<div class="dim">${esc(kizHerkunftText(r.origin.key_name, level))}</div>`
      : `<input id="${pre}-key-${def.id}" type="text" value="${esc(kizHat(own, "key_name") ? own.key_name : "")}" placeholder="${esc(r.origin.key_name === "inherit" ? r.key_name : "KEY_NAME")}" style="width:100%"${sperre}>${hinweis("key_name")}`;
    /* Position: 1 wird zuerst versucht (#1709). Gesetzt wird sie in der Bibliothek; Serie und Buch zeigen sie. */
    const pos = level === "library"
      ? `<input id="${pre}-pos-${def.id}" type="number" min="1" step="1" value="${platz}" style="width:64px"${sperre}>`
      : `${platz}<div class="dim">${level === "book" ? "Reihenfolge der Bibliothek" : "aus Bibliothek"}</div>`;
    /* Tageslimits je Verbindung (#1711): in der Bibliothek gesetzt, in Serie und Buch nur gezeigt. */
    const limit = level === "library"
      ? `<div class="row" style="gap:4px"><input id="${pre}-run-${def.id}" type="number" min="1" step="1" value="${r.limit_runs != null ? esc(String(r.limit_runs)) : ""}" placeholder="Läufe" style="width:64px"${sperre}><input id="${pre}-eur-${def.id}" type="number" min="0" step="0.01" value="${r.limit_eur != null ? esc(String(r.limit_eur)) : ""}" placeholder="€" style="width:64px"${sperre}></div>`
      : `<span class="dim">${r.limit_runs != null ? esc(String(r.limit_runs)) + " Läufe" : "kein Limit"}</span>${r.limit_eur != null ? `<div class="dim">≈ ${esc(String(r.limit_eur).replace(".", ","))} €</div>` : ""}`;
    const dienst = typeof kidlZeile === "function" ? kidlZeile(r.type, {base_url:r.base_url}) : "";
    const st = typeof o.status === "function" ? o.status(r) : null;
    const status = st ? `<span style="color:${st.tone === "ok" ? "var(--status-ki-ok)" : st.tone === "warn" ? "var(--text-danger-strong)" : "var(--status-ki-idle)"}">●</span> <span class="dim">${esc(st.text)}</span>` : "";
    return `<tr id="${pre}-row-${def.id}"><td>${steuerung}${dienst}</td><td>${modell}${url}</td><td>${key}</td><td>${pos}</td><td>${limit}</td><td>${status}</td></tr>`;
  }).join("");
  /* Denkmodus-Hinweis bei OpenAI-kompatiblen Verbindungen (#1391): über die Schnittstelle lässt er sich hier nicht abschalten. */
  const denk = defs.some(d => kizArt(d) === "openai_compatible")
    ? `<p class="dim" style="margin:6px 0 0">Modelle mit Denkmodus (etwa <code>qwen3</code>) antworten mit eingeschaltetem Denken und brauchen ein Vielfaches an Zeit. Abschalten geht hier nicht: lege im Server ein Modell mit <code>think: false</code> an und trage seinen Namen ein (#1391).</p>`
    : "";
  const adresse = defs.some(d => kizArt(d) === "openai_compatible") ? " · Adresse" : "";
  return `<table class="kv"><tr><td class="dim">Verbindung</td><td class="dim">Modell${adresse}</td><td class="dim">KEY_NAME</td><td class="dim">Position</td><td class="dim">Limit je Tag</td><td class="dim">Status</td></tr>${rows}</table>${denk}`;
}
/* Eingaben lesen: nur gesetzte Felder kommen zurück (fehlt = erben). `leser(id)` liefert Wert bzw. checked.
   Name und Position gelten nur in der Bibliothek: die Verbindung selbst gehört der Bibliothek (#1709). */
function kizWerte(o){
  o = o || {};
  const level = o.level || "library", pre = o.prefix || "kiz", leser = o.leser || (() => ""), out = {};
  for (const def of o.defs || []){
    const on = leser(pre + "-on-" + def.id), row = {};
    if (level === "library") row.enabled = !!on;
    else if (on === "an") row.enabled = true; else if (on === "aus") row.enabled = false;
    const model = String(leser(pre + "-model-" + def.id) || "").trim(); if (model) row.model = model;
    const key = String(leser(pre + "-key-" + def.id) || "").trim().toUpperCase(); if (key) row.key_name = key;
    const url = String(leser(pre + "-url-" + def.id) || "").trim(); if (url) row.base_url = url;
    if (level === "library"){
      const name = String(leser(pre + "-name-" + def.id) || "").trim(); if (name) row.name = name;
      const pos = Number(String(leser(pre + "-pos-" + def.id) || "").trim()); if (pos > 0) row.position = Math.round(pos);
    }
    out[def.id] = row;
  }
  return out;
}
/* Der ai-Block einer Serie: nur die überschriebenen Verbindungen. Die Reihenfolge (Position) gehört der
   Bibliothek; die Serie erbt sie (#1709). */
function kizBlock(defs, werte){
  const accesses = {};
  for (const def of defs || []){ const w = (werte || {})[def.id] || {}; if (Object.keys(w).length) accesses[def.id] = w; }
  return {accesses};
}

/* ---------- Bausteine im Texteditor (#792, Q162 und Q163) ----------
   „+ Baustein“ in der Leiste des Abschnitts-Editors (EasyMDE, editor-web.js): Katalog der Bausteine der eingeschalteten Plugins aus dem Buch lesen
   (`.ghostwriter/plugins/<name>/plugin.yml` → `blocks`, nur Plugins mit der Art `blocks`), ein Formular nach dem JSON-Schema `attributes` des Bausteins und die
   Schreibweise aus scripts/blocks.py (#791) in den Text setzen:

     ::: {.baustein name="<plugin>/<baustein>" attr="wert"}      Block (kind: block), Inhalt bis zur schließenden :::
     :::
     [Text]{.baustein name="<plugin>/<baustein>" attr="wert"}    im Fließtext (kind: inline)

   Steht der Cursor in einem vorhandenen Baustein, öffnet derselbe Knopf („Baustein bearbeiten“) das Formular mit den Werten des Texts. Die Attribute prüft die
   App vorab im Browser (Teilmenge von JSON-Schema, Werte immer als Text wie in blocks._attrs); verbindlich prüft weiterhin der Kern (`validate_project.py`).
   Die Vorschau ist eine Platzhalter-Karte: Die Darstellung (`render.*`) sind Python-Skripte der Plugins und laufen erst beim Buchbau, nie im Browser.
   Die Erkennung im Text ist eine Übertragung von blocks.find_uses (Code und Kommentare zählen nicht). Ohne eingeschaltetes Plugin mit Bausteinen erscheint kein Knopf. */
const BS_DIR = ".ghostwriter/plugins/", BS_TOKEN = /^[a-z][a-z0-9-]*$/;
const BS_CODE_RE = /```[\s\S]*?```|~~~[\s\S]*?~~~|`[^`\n]*`|<!--[\s\S]*?-->/g;
const BS_OPEN_RE = /^(:{3,})\s*\{([^}]*)\}\s*$/, BS_FENCE_OPEN_RE = /^:{3,}\s*\S/, BS_FENCE_CLOSE_RE = /^:{3,}\s*$/;
const BS_ATTR_RE = /([A-Za-z_][\w-]*)=(?:"([^"]*)"|'([^']*)'|(\S+))/g;
const BS_KIND_TEXT = {block:"Block (eigener Platz)", inline:"im Fließtext"};
const BS_UNCHECKED = ["anyOf", "oneOf", "allOf", "not", "if", "then", "else", "$ref", "dependentRequired", "dependentSchemas", "patternProperties", "propertyNames", "minProperties", "maxProperties", "contains"];

/* ----- Erkennen im Text (wie blocks.find_uses) ----- */
const bsIsBaustein = attr => /(?:^|\s)\.baustein(?:\s|$)/.test(attr);
function bsAttrs(attr){   // [[Schlüssel, Wert]] in Textreihenfolge; „name“ steht hier noch dabei
  const out = []; BS_ATTR_RE.lastIndex = 0;
  for (let m = BS_ATTR_RE.exec(attr); m; m = BS_ATTR_RE.exec(attr)) out.push([m[1], m[2] !== undefined ? m[2] : m[3] !== undefined ? m[3] : m[4]]);
  return out;
}
function bsUse(kind, attr, content, start, end, line){
  const pairs = bsAttrs(attr), n = pairs.find(p => p[0] === "name");
  return {kind, name:n ? n[1] : "", attrs:pairs.filter(p => p[0] !== "name"), content, start, end, line};
}
function bsFind(text){
  text = String(text || "");
  if (text.indexOf(".baustein") < 0) return [];
  const masked = text.replace(BS_CODE_RE, m => m.replace(/[^\n]/g, " ")), lines = masked.split("\n"), raw = text.split("\n"), offsets = [], uses = [], covered = [];
  let pos = 0; for (const ln of lines){ offsets.push(pos); pos += ln.length + 1; }
  for (let i = 0; i < lines.length;){
    const m = BS_OPEN_RE.exec(lines[i]);
    if (m && bsIsBaustein(m[2])){
      let depth = 1, j = i + 1;
      while (j < lines.length && depth){ if (BS_FENCE_CLOSE_RE.test(lines[j])) depth--; else if (BS_FENCE_OPEN_RE.test(lines[j])) depth++; j++; }
      const endLine = depth === 0 ? j - 1 : lines.length - 1, innerEnd = depth === 0 ? endLine : lines.length;
      const content = raw.slice(i + 1, innerEnd).join("\n").replace(/^\n+|\n+$/g, "");
      const end = Math.min(endLine < lines.length ? offsets[endLine] + lines[endLine].length : text.length, text.length);
      const u = bsUse("block", m[2], content, offsets[i], end, i + 1); u.closed = depth === 0; uses.push(u); covered.push([offsets[i], end]);
      i = j; continue;
    }
    i++;
  }
  const re = /\[([^\]\n]*)\]\{([^}\n]*)\}/g;
  for (let m = re.exec(masked); m; m = re.exec(masked)){
    if (!bsIsBaustein(m[2]) || covered.some(([a, b]) => a <= m.index && m.index < b)) continue;
    uses.push(bsUse("inline", m[2], text.slice(m.index + 1, m.index + 1 + m[1].length), m.index, m.index + m[0].length, text.slice(0, m.index).split("\n").length));
  }
  return uses.sort((a, b) => a.start - b.start);
}
/* Der Baustein, in dem die Textstelle [from, to] beginnt; Block: auch jede Stelle in den Zeilen davon */
const bsAt = (text, from) => bsFind(text).find(u => u.start <= from && from <= u.end) || null;

/* ----- Schreiben (Gegenstück zur Erkennung) ----- */
function bsQuote(v){   // Werte stehen in { } auf einer Zeile: weder „}“ noch Zeilenumbruch; Anführungszeichen wie in blocks._attrs
  v = String(v);
  if (/[}\n]/.test(v)) return null;
  return v.indexOf('"') < 0 ? '"' + v + '"' : v.indexOf("'") < 0 ? "'" + v + "'" : null;
}
function bsFormat(kind, name, attrs, content){   // attrs: [[Schlüssel, Wert]]; Ergebnis oder null, wenn ein Wert nicht schreibbar ist
  const parts = [".baustein", 'name="' + name + '"'];
  for (const [k, v] of attrs){ const q = bsQuote(v); if (q === null || !/^[A-Za-z_][\w-]*$/.test(k)) return null; parts.push(k + "=" + q); }
  content = String(content || "");
  if (kind === "block") return "::: {" + parts.join(" ") + "}\n" + (content.replace(/^\n+|\n+$/g, "") ? content.replace(/^\n+|\n+$/g, "") + "\n" : "") + ":::";
  if (/[\]\n]/.test(content)) return null;
  return "[" + content + "]{" + parts.join(" ") + "}";
}
/* Zeilen einer Textstelle [from, to]: [Zeilenanfang, Zeilenende]; eine Auswahl, die am Anfang einer Zeile endet (Dreifachklick), schließt diese Zeile nicht ein */
function bsSpan(text, from, to){
  if (to > from && text[to - 1] === "\n") to--;
  const ls = from <= 0 ? 0 : text.lastIndexOf("\n", from - 1) + 1; let le = text.indexOf("\n", to); if (le < 0) le = text.length;
  return [ls, le];
}
const bsLinesOf = (text, from, to) => { const [a, b] = bsSpan(text, from, to); return text.slice(a, b); };
/* Einsetzstelle: {from, to, text} für die Ersetzung im Markdown. Block: leere Zeile wird ersetzt, eine Auswahl umschlossen, sonst hinter die Zeile; immer mit Leerzeile davor und danach. */
function bsPlace(text, from, to, kind, snippet){
  if (kind !== "block") return {from, to, text:snippet};
  const [ls, le] = bsSpan(text, from, to), replace = from !== to || !text.slice(ls, le).trim(), a = replace ? ls : le, b = le;
  const before = text.slice(0, a), after = text.slice(b);
  const pre = a === 0 ? "" : /\n\n$/.test(before) ? "" : /\n$/.test(before) ? "\n" : "\n\n";
  const post = after === "" ? "" : after.startsWith("\n\n") ? "" : "\n";
  return {from:a, to:b, text:pre + snippet + post};
}

/* ----- Formular und Vorabprüfung nach dem JSON-Schema `attributes` ----- */
function bsFields(schema, existing){
  const props = schema && typeof schema === "object" && schema.properties && typeof schema.properties === "object" ? schema.properties : {};
  const req = new Set(Array.isArray(schema && schema.required) ? schema.required : []), out = [];
  for (const key of Object.keys(props)){
    if (key === "name" || !/^[A-Za-z_][\w-]*$/.test(key)) continue;
    const p = props[key] && typeof props[key] === "object" ? props[key] : {};
    const type = Array.isArray(p.type) ? p.type.join("|") : String(p.type || "string");
    out.push({key, type, required:req.has(key), label:String(p.title || key), hint:String(p.description || ""), enums:Array.isArray(p.enum) ? p.enum.map(String) : (p.const !== undefined ? [String(p.const)] : null),
      pattern:typeof p.pattern === "string" ? p.pattern : "", min:Number.isInteger(p.minLength) ? p.minLength : null, max:Number.isInteger(p.maxLength) ? p.maxLength : null,
      value:p.default !== undefined && typeof p.default !== "object" ? String(p.default) : "", extra:false});
  }
  for (const [k] of existing || []) if (k !== "name" && !out.some(f => f.key === k)) out.push({key:k, type:"string", required:false, label:k, hint:"Nicht im Schema des Bausteins", enums:null, pattern:"", min:null, max:null, value:"", extra:true});
  return out;
}
function bsRegex(p){ try { return new RegExp(p, "u"); } catch (e) { try { return new RegExp(p); } catch (e2) { return null; } } }
/* Werte sind Text (wie im Manuskript); {fehler:[…], teilweise:bool}: teilweise = das Schema nutzt Schlüsselwörter, die der Browser nicht prüft */
function bsValidate(schema, values){
  const errors = []; let partial = false;
  if (!schema || typeof schema !== "object") return {fehler:errors, teilweise:false};
  if (BS_UNCHECKED.some(k => k in schema)) partial = true;
  const props = schema.properties && typeof schema.properties === "object" ? schema.properties : {}, keys = Object.keys(values || {});
  for (const k of Array.isArray(schema.required) ? schema.required : []) if (!(k in values) || values[k] === "") errors.push(`„${k}“ fehlt (Pflichtangabe)`);
  if (schema.additionalProperties === false) for (const k of keys) if (!(k in props)) errors.push(`„${k}“ ist kein Attribut dieses Bausteins`);
  for (const k of keys){
    const p = props[k], v = String(values[k]); if (!p || typeof p !== "object") continue;
    if (BS_UNCHECKED.some(x => x in p)) partial = true;
    if (p.type !== undefined){
      const types = Array.isArray(p.type) ? p.type : [p.type];
      if (!types.includes("string")){ errors.push(`„${k}“: Attribute stehen im Text als Zeichenfolge, das Schema verlangt „${types.join("“ oder „")}“`); continue; }
    }
    if (Array.isArray(p.enum) && !p.enum.map(String).includes(v)) errors.push(`„${k}“: erlaubt sind ${p.enum.map(x => "„" + x + "“").join(", ")}`);
    if (p.const !== undefined && String(p.const) !== v) errors.push(`„${k}“ muss „${p.const}“ sein`);
    if (typeof p.pattern === "string"){ const re = bsRegex(p.pattern); if (re && !re.test(v)) errors.push(`„${k}“: „${v}“ passt nicht zum Muster ${p.pattern}`); else if (!re) partial = true; }
    if (Number.isInteger(p.minLength) && Array.from(v).length < p.minLength) errors.push(`„${k}“ ist zu kurz (mindestens ${p.minLength} Zeichen)`);
    if (Number.isInteger(p.maxLength) && Array.from(v).length > p.maxLength) errors.push(`„${k}“ ist zu lang (höchstens ${p.maxLength} Zeichen)`);
  }
  return {fehler:errors, teilweise:partial};
}

/* ----- Katalog: Bausteine der eingeschalteten, eingespielten Plugins ----- */
const BS_CATALOG = {key:"", promise:null};
function bsEnabled(){ const p = S.cfg && S.cfg.plugins; return p && typeof p === "object" && !Array.isArray(p) ? Object.keys(p).filter(n => BS_TOKEN.test(n)).sort() : []; }
async function bsLoad(){
  const names = bsEnabled(), entries = [], notes = [];
  for (const name of names){
    let f; try { f = await getFile(BS_DIR + name + "/plugin.yml", S.readRef, false, true); } catch (e) { notes.push(`Plugin „${name}“ ist eingeschaltet, aber nicht eingespielt.`); continue; }
    let data; try { data = window.jsyaml.load(f.text); } catch (e) { notes.push(`Plugin „${name}“: plugin.yml ist kein gültiges YAML.`); continue; }
    if (!data || typeof data !== "object" || (data.name && data.name !== name) || !Array.isArray(data.kinds) || !data.kinds.includes("blocks") || !data.blocks || typeof data.blocks !== "object") continue;
    for (const [b, def] of Object.entries(data.blocks)){
      if (!BS_TOKEN.test(b) || !def || typeof def !== "object" || (def.kind !== "block" && def.kind !== "inline")) continue;
      const t = def.title && typeof def.title === "object" ? def.title : {};
      entries.push({name:name + "/" + b, plugin:name, key:b, kind:def.kind, title:String(t.de || t.en || b), schema:def.attributes && typeof def.attributes === "object" ? def.attributes : null, required:def.required_for_edition === true});
    }
  }
  return {entries, notes};
}
function bsCatalog(){   // gemerkt je Stand und Pluginliste; ein Fehler wird nicht gemerkt
  const key = (S.readRef || "") + "|" + (S.head || "") + "|" + bsEnabled().join(",");
  if (BS_CATALOG.key !== key || !BS_CATALOG.promise){
    BS_CATALOG.key = key; BS_CATALOG.promise = bsLoad().catch(e => { BS_CATALOG.promise = null; return {entries:[], notes:[]}; });
  }
  return BS_CATALOG.promise;
}

/* ----- Oberfläche: Formular unter der Leiste ----- */
const BS_UI = {panel:null, ed:null, st:null, cat:null};
function bsClose(){
  if (BS_UI.panel){ BS_UI.panel.remove(); }
  const ed = BS_UI.ed; BS_UI.panel = null; BS_UI.ed = null; BS_UI.st = null;
  if (ed && ed.codemirror) ed.codemirror.focus();
}
function bsField(f, i, v){
  const id = "gw-bs-f" + i, req = f.required ? ' <span class="dim">(Pflicht)</span>' : "", hint = f.hint ? `<span class="dim gw-bs-hint">${esc(f.hint)}</span>` : (f.pattern ? `<span class="dim gw-bs-hint">Muster: ${esc(f.pattern)}</span>` : "");
  if (f.enums) return `<label class="gw-bs-row" for="${id}"><span>${esc(f.label)}${req}</span><select class="in" id="${id}" data-bs-key="${esc(f.key)}">${(f.required ? "" : '<option value=""></option>') + f.enums.map(o => `<option value="${esc(o)}"${o === v ? " selected" : ""}>${esc(o)}</option>`).join("")}</select>${hint}</label>`;
  return `<label class="gw-bs-row" for="${id}"><span>${esc(f.label)}${f.label !== f.key ? ` <span class="dim">(${esc(f.key)})</span>` : ""}${req}</span><input class="in" id="${id}" data-bs-key="${esc(f.key)}" value="${esc(v)}" autocomplete="off">${hint}</label>`;
}
function bsRenderFields(){
  const st = BS_UI.st, p = BS_UI.panel, e = st.entry;
  st.fields = bsFields(e && e.schema, st.extra);
  p.querySelector(".gw-bs-fields").innerHTML = st.fields.map((f, i) => bsField(f, i, st.values[f.key] !== undefined ? st.values[f.key] : f.value)).join("");
  st.fields.forEach(f => { if (st.values[f.key] === undefined) st.values[f.key] = f.value; });
  const kind = e ? e.kind : st.kind, lab = p.querySelector(".gw-bs-content-label"), inp = p.querySelector(".gw-bs-content");
  lab.firstChild.nodeValue = kind === "block" ? "Inhalt (Text zwischen den Zeilen mit :::, freiwillig)" : "Text im Fließtext";
  inp.value = st.content;
}
/* Werte aus den Feldern → {pairs, fehler, text, vorschau}; leere freiwillige Attribute entfallen */
function bsCompute(){
  const st = BS_UI.st, e = st.entry, kind = e ? e.kind : st.kind, pairs = [], values = Object.create(null);
  for (const f of st.fields){ const v = st.values[f.key] || ""; if (v !== "" || f.required){ pairs.push([f.key, v]); values[f.key] = v; } }
  const res = e ? bsValidate(e.schema, values) : {fehler:[], teilweise:false}, errors = res.fehler.slice();
  const name = e ? e.name : st.name, text = bsFormat(kind, name, pairs, st.content);
  if (text === null) errors.push('Ein Wert oder der Text enthält ein Zeichen, das in dieser Schreibweise nicht geht („}“, Zeilenumbruch in Attributen, „]“ im Fließtext-Text).');
  else { const back = bsFind(text); if (back.length !== 1 || back[0].name !== name || back[0].attrs.length !== pairs.length) errors.push("Der Inhalt passt nicht in die Schreibweise (etwa eine Zeile nur mit :::)."); }
  return {pairs, errors, text:text || "", partial:res.teilweise, kind, name, entry:e};
}
function bsCard(c){
  const t = c.entry ? c.entry.title : c.name, rows = c.pairs.map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`).join("");
  return `<div class="gw-bs-card" role="group" aria-label="Vorschau des Bausteins"><div class="gw-bs-card-head"><b>${esc(t)}</b> <span class="dim">${esc(c.name)} · ${esc(BS_KIND_TEXT[c.kind] || c.kind)}</span></div>`
    + (rows ? `<table>${rows}</table>` : `<p class="dim">Keine Attribute.</p>`)
    + (BS_UI.st.content ? `<p class="gw-bs-card-content">${esc(BS_UI.st.content.length > 160 ? BS_UI.st.content.slice(0, 160) + " …" : BS_UI.st.content)}</p>` : "")
    + `<p class="dim gw-bs-card-note">Platzhalter-Vorschau: So sieht der Baustein erst beim Buchbau aus (PDF, E-Book, Word). Die Darstellung rechnet das Plugin im Buch, nicht diese App.</p></div>`;
}
function bsRefresh(){
  const p = BS_UI.panel; if (!p) return;
  const c = bsCompute(), st = BS_UI.st, known = !!c.entry;
  p.querySelector(".gw-bs-check").innerHTML = (c.errors.length ? `<ul class="gw-bs-err" role="alert">${c.errors.map(m => `<li>${esc(m)}</li>`).join("")}</ul>` : "")
    + (c.partial ? `<p class="dim">Das Schema nutzt Angaben, die nur der Buchbau vollständig prüft.</p>` : "")
    + (!known ? `<p class="gw-bs-warn">Baustein „${esc(c.name)}“ ist in den eingeschalteten Plugins nicht zu finden (Plugin nicht eingespielt oder ausgeschaltet). Die Attribute werden ohne Prüfung übernommen.</p>` : "");
  p.querySelector(".gw-bs-preview").innerHTML = c.text ? bsCard(c) + `<pre class="gw-bs-src" aria-label="Schreibweise im Text">${esc(c.text)}</pre>` : "";
  const apply = p.querySelector('[data-bs="apply"]'), cm = BS_UI.ed.codemirror, locked = !!cm.getOption("readOnly");
  apply.disabled = !!c.errors.length || !c.text || locked; apply.title = locked ? "Der Text ist gesperrt." : "";
  st.last = c;
}
function bsApply(){
  const st = BS_UI.st, ed = BS_UI.ed, cm = ed.codemirror; if (!st) return;
  bsRefresh(); const c = st.last;
  if (!c || c.errors.length || !c.text || cm.getOption("readOnly")) return;
  const value = cm.getValue(), at = p => cm.posFromIndex(p);
  const r = st.use ? {from:st.use.start, to:st.use.end, text:c.text} : bsPlace(value, st.from, st.to, c.kind, c.text);
  cm.replaceRange(r.text, at(r.from), at(r.to));
  bsClose();
}
/* Vorbelegung des Inhalts aus der Auswahl: Block = die Zeilen der Auswahl (sie werden umschlossen), Fließtext = der markierte Text */
const bsStart = (value, from, to, kind) => kind === "block" ? (from !== to ? bsLinesOf(value, from, to) : "") : value.slice(from, to).replace(/[\]\n]/g, " ");
/* Knopf der Leiste: Cursor in einem Baustein → bearbeiten, sonst einfügen. */
async function bsOpen(ed){
  const cm = ed.codemirror, ctx = typeof GW_EDITOR !== "undefined" ? GW_EDITOR.active : null; if (!ctx || ctx.editor !== ed) return;
  if (BS_UI.panel){ bsClose(); return; }   // zweiter Klick schließt
  if (cm.getOption("readOnly")) return;
  const cat = await bsCatalog(); if (!ctx.editor || GW_EDITOR.active !== ctx) return;
  const value = cm.getValue(), from = cm.indexFromPos(cm.getCursor("from")), to = cm.indexFromPos(cm.getCursor("to")), use = bsAt(value, from);
  const entry = use ? cat.entries.find(e => e.name === use.name) || null : cat.entries[0] || null;
  const st = {entry, use, from, to, cat, value, touched:false, values:Object.create(null), extra:use ? use.attrs : [], content:"", name:use ? use.name : "", kind:use ? use.kind : (entry ? entry.kind : "block"), fields:[]};
  if (use){ use.attrs.forEach(([k, v]) => { st.values[k] = v; }); st.content = use.content; }
  else if (entry) st.content = bsStart(value, from, to, entry.kind);
  const p = document.createElement("section"); p.className = "gw-bs"; p.setAttribute("aria-label", use ? "Baustein bearbeiten" : "Baustein einfügen");
  const choices = use ? "" : `<label class="gw-bs-row" for="gw-bs-entry"><span>Baustein</span><select class="in" id="gw-bs-entry">${cat.entries.map((e, i) => `<option value="${i}">${esc(e.title)} (${esc(e.name)}) · ${esc(BS_KIND_TEXT[e.kind])}</option>`).join("")}</select></label>`;
  p.innerHTML = `<div class="gw-bs-head"><b>${use ? "Baustein bearbeiten" : "Baustein einfügen"}</b> <button type="button" class="link" data-bs="close">Schließen</button></div>`
    + (cat.notes.length ? `<p class="dim">${cat.notes.map(esc).join(" ")}</p>` : "")
    + (!use && !cat.entries.length ? `<p class="dim">Kein eingeschaltetes Plugin dieses Buchs bringt Bausteine mit.</p>` : choices
    + `<div class="gw-bs-fields"></div><label class="gw-bs-row" for="gw-bs-content"><span class="gw-bs-content-label">Inhalt</span><textarea class="in gw-bs-content" id="gw-bs-content" rows="2"></textarea></label>`
    + `<div class="gw-bs-check" aria-live="polite"></div><div class="gw-bs-preview"></div>`
    + `<div class="gw-bs-actions"><button type="button" class="btn pri" data-bs="apply">${use ? "Übernehmen" : "Einfügen"}</button> <button type="button" class="btn" data-bs="close">Abbrechen</button></div>`);
  const host = cm.getWrapperElement().parentNode; host.before(p);
  BS_UI.panel = p; BS_UI.ed = ed; BS_UI.st = st; ctx.baustein = p;
  if (p.querySelector(".gw-bs-fields")){
    bsRenderFields(); bsRefresh();
    const sync = ev => { const t = ev.target; if (t.dataset && t.dataset.bsKey !== undefined) st.values[t.dataset.bsKey] = t.value; else if (t.id === "gw-bs-content"){ st.content = t.value; st.touched = true; } else return; bsRefresh(); };
    p.addEventListener("input", sync); p.addEventListener("change", sync);   // Auswahlfelder melden je nach Gerät nur „change“
    p.addEventListener("change", ev => { const t = ev.target; if (t.id === "gw-bs-entry"){ st.entry = cat.entries[Number(t.value)]; st.kind = st.entry.kind; st.values = Object.create(null); if (!st.touched) st.content = bsStart(st.value, st.from, st.to, st.kind); bsRenderFields(); bsRefresh(); } });
    p.addEventListener("click", ev => { const b = ev.target.closest && ev.target.closest("[data-bs]"); if (!b) return; if (b.dataset.bs === "close") bsClose(); else if (b.dataset.bs === "apply") bsApply(); });
    p.addEventListener("keydown", ev => { if (ev.key === "Escape"){ ev.stopPropagation(); bsClose(); } });
    const first = p.querySelector("input,select"); if (first) first.focus();
  } else p.addEventListener("click", ev => { if (ev.target.closest && ev.target.closest('[data-bs="close"]')) bsClose(); });
}
/* Zustand des Knopfs: „+ Baustein“ oder „Baustein bearbeiten“, je nach Cursor */
function bsLabel(ed){
  const cm = ed.codemirror, btn = ed.gui && ed.gui.toolbar && ed.gui.toolbar.querySelector(".gw-bs-btn"); if (!btn) return;
  const value = cm.getValue(), in_ = value.indexOf(".baustein") >= 0 && !!bsAt(value, cm.indexFromPos(cm.getCursor("from")));
  btn.textContent = in_ ? "Baustein bearbeiten" : "+ Baustein"; btn.title = in_ ? "Baustein an der Cursorstelle bearbeiten" : "Baustein aus den eingeschalteten Plugins einfügen";
}
/* Aufruf aus editor-web.js: Knopf nur, wenn Bausteine da sind; ohne Plugins keine Anfrage ans Netz */
async function bsTool(){
  if (!bsEnabled().length) return null;
  const cat = await bsCatalog();
  return cat.entries.length ? {name:"baustein", action:ed => { bsOpen(ed); }, className:"gw-editor-tool gw-bs-btn", title:"Baustein aus den eingeschalteten Plugins einfügen", icon:"+ Baustein"} : null;
}
function bsAttach(ed){
  ed.codemirror.on("cursorActivity", () => bsLabel(ed)); bsLabel(ed);
  return () => { if (BS_UI.panel) BS_UI.panel.remove(); BS_UI.panel = null; BS_UI.ed = null; BS_UI.st = null; };
}

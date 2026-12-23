/* ---------- Formulierungshilfe im Editor (#1366, Q410) ----------
   Knopf in der Editorleiste; Bereich ist die Auswahl oder der Absatz am Cursor. Der Vorschlag kommt aus
   formulierung-web.js (frmLauf), der Vergleich steht im Panel unter dem Editor, eingesetzt wird erst nach
   „Übernehmen“. Der Absatz geht nur an das Modell auf diesem Gerät; nichts wird hochgeladen. */
const FRME = {offen:false, md:null, from:0, to:0, art:"umformulieren", laeuft:false, hinweis:"", karte:null, panel:null};

/* Der Absatz um eine Stelle: von Leerzeile zu Leerzeile, außen ohne Leerraum. Steht die Stelle in einer
   Leerzeile, zählt der nächste Absatz. */
function frmEdAbsatz(value, at){
  const v = String(value == null ? "" : value), p = Math.max(0, Math.min(Number(at) || 0, v.length));
  const teile = [], re = /[^\n](?:[^\n]|\n(?![ \t]*\n))*/g;
  let m; while ((m = re.exec(v))){ teile.push({from:m.index, to:m.index + m[0].length, text:m[0]}); if (!m[0]) re.lastIndex++; }
  const t = teile.find(x => p >= x.from && p <= x.to) || teile.find(x => x.from >= p) || teile[teile.length - 1];
  if (!t) return {from:0, to:0, text:""};
  const roh = t.text;
  return {from:t.from + (roh.length - roh.trimStart().length), to:t.to - (roh.length - roh.trimEnd().length), text:roh.trim()};
}

/* Bereich zum Bearbeiten: die Auswahl, sonst der Absatz am Cursor. Beide Editoren bieten `md.codemirror`. */
function frmEdBereich(md){
  const cm = md && md.codemirror;
  if (!cm || typeof cm.getValue !== "function") return null;
  const value = cm.getValue();
  let from = 0, to = 0;
  try { from = cm.indexFromPos(cm.getCursor("from")); to = cm.indexFromPos(cm.getCursor("to")); } catch (e) { from = 0; to = 0; }
  if (to > from) return {value, from, to, text:value.slice(from, to), auswahl:true};
  const p = frmEdAbsatz(value, from);
  return {value, from:p.from, to:p.to, text:p.text, auswahl:false};
}

/* Einsetzen über denselben Weg wie die Formatierungsleiste: Milkdown baut den Editor neu auf (`edit`),
   EasyMDE ersetzt die Spanne im CodeMirror. Die Auswahl steht danach auf dem neuen Text. */
function frmEdErsetzen(md, text, from, to){
  const cm = md && md.codemirror;
  if (!cm) return false;
  const t = String(text == null ? "" : text);
  if (typeof cm.edit === "function"){ cm.edit(cm.getValue().slice(0, from) + t + cm.getValue().slice(to), from, from + t.length); return true; }
  if (typeof cm.replaceRange !== "function") return false;
  cm.replaceRange(t, cm.posFromIndex(from), cm.posFromIndex(to));
  if (typeof cm.setSelection === "function") cm.setSelection(cm.posFromIndex(from), cm.posFromIndex(from + t.length));
  return true;
}

/* Panel-Inhalt: Arten, Stand, Knöpfe und der Vergleich. Eigene Marke `data-frme`, damit der Klick-Handler der
   eigenen Seite (data-frm) nicht mithört. */
function frmEdPanelHtml(){
  const art = (typeof FRM_ARTEN !== "undefined" ? FRM_ARTEN : []).map(a =>
    `<button type="button" class="btn" data-frme="art" data-id="${esc(a.id)}" aria-pressed="${FRME.art === a.id}">${esc(a.label)}</button>`).join(" ");
  const k = FRME.karte;
  const diff = k ? k.teile.map(t => t.t === "gleich" ? esc(t.s) : t.t === "weg" ? `<del>${esc(t.s)}</del>` : `<ins>${esc(t.s)}</ins>`).join(" ") : "";
  const zahl = (a, b, name) => `<tr><td class="dim">${name}</td><td>${a}</td><td>${b}</td></tr>`;
  const karte = k ? `<table class="kv"><tr><td class="dim">Zahl</td><td class="dim">bisher</td><td class="dim">Vorschlag</td></tr>
    ${zahl(k.alt.zeichen, k.neu.zeichen, "Zeichen")}${zahl(k.alt.woerter, k.neu.woerter, "Wörter")}${zahl(k.alt.saetze, k.neu.saetze, "Sätze")}</table>
    <p>${diff}</p>` : "";
  const knoepfe = FRME.laeuft
    ? '<button type="button" class="btn" data-frme="stop">Anhalten</button>'
    : k ? '<button type="button" class="btn pri" data-frme="take">Übernehmen</button> <button type="button" class="btn" data-frme="drop">Verwerfen</button>'
        : '<button type="button" class="btn pri" data-frme="go">Vorschlag holen</button>';
  return `<div class="row" style="gap:8px;margin-bottom:8px"><b>Formulierungshilfe</b> <span class="dim" id="frme-stand">${esc(FRME.hinweis)}</span></div>
    <div class="row" style="gap:8px;margin-bottom:8px">${art}</div>
    <div class="row" style="gap:8px;margin-bottom:8px">${knoepfe} <button type="button" class="btn" data-frme="close">Schließen</button></div>
    ${karte}`;
}

function frmEdMalen(){ if (FRME.panel) FRME.panel.innerHTML = frmEdPanelHtml(); }
function frmEdStand(){
  const el = FRME.panel && typeof FRME.panel.querySelector === "function" ? FRME.panel.querySelector("#frme-stand") : null;
  if (el) el.textContent = FRME.hinweis;
}

function frmEdPanel(md){
  if (FRME.panel) return FRME.panel;   // beim Wechsel des Abschnitts räumt editorRelease() auf
  const cm = md && md.codemirror, wrap = cm && typeof cm.getWrapperElement === "function" ? cm.getWrapperElement() : null;
  if (!wrap || !wrap.parentNode || typeof document === "undefined") return null;
  const el = document.createElement("section");
  el.className = "card gw-frm-editor"; el.setAttribute("role", "region"); el.setAttribute("aria-label", "Formulierungshilfe");
  el.addEventListener("click", frmEdKlick);
  wrap.parentNode.insertBefore(el, wrap.nextSibling);
  return (FRME.panel = el);
}

function frmEdSchliessen(){
  const el = FRME.panel; if (el && typeof el.remove === "function") el.remove();
  FRME.panel = null; FRME.offen = false; FRME.karte = null; FRME.laeuft = false; FRME.hinweis = "";
  return true;
}

function frmEdOeffnen(md){
  if (!md) return false;
  FRME.md = md; FRME.offen = true; FRME.karte = null; FRME.laeuft = false; FRME.hinweis = "";
  if (!frmEdPanel(md)) return false;
  const b = frmEdBereich(md);
  FRME.from = b ? b.from : 0; FRME.to = b ? b.to : 0;
  if (!b || !b.text) FRME.hinweis = "Bitte einen Absatz schreiben oder markieren.";
  else if (typeof frmPruef === "function"){ const p = frmPruef(b.text); if (!p.ok) FRME.hinweis = p.grund; }
  frmEdMalen();
  return true;
}

async function frmEdLauf(){
  if (FRME.laeuft || !FRME.md) return false;
  const b = frmEdBereich(FRME.md);
  if (!b || !b.text){ FRME.hinweis = "Bitte einen Absatz schreiben oder markieren."; frmEdMalen(); return false; }
  if (typeof frmLauf !== "function"){ FRME.hinweis = "Die Formulierungshilfe ist nicht geladen."; frmEdMalen(); return false; }
  FRME.from = b.from; FRME.to = b.to; FRME.laeuft = true; FRME.karte = null; FRME.hinweis = "Schreibt …";
  frmEdMalen();
  let r;
  try {
    r = await frmLauf(b.text, FRME.art, {onText:t => { FRME.hinweis = "Schreibt … " + String(t == null ? "" : t).length + " Zeichen"; frmEdStand(); }});
  } finally { FRME.laeuft = false; }
  if (r && r.ok){ FRME.karte = r.vergleich; FRME.hinweis = ""; }
  else FRME.hinweis = (r && r.grund) || "Kein Vorschlag.";
  frmEdMalen();
  return !!(r && r.ok);
}

function frmEdKlick(ev){
  const b = ev && ev.target && typeof ev.target.closest === "function" ? ev.target.closest("[data-frme]") : null;
  if (!b) return;
  const k = b.dataset.frme;
  if (ev.preventDefault) ev.preventDefault();
  if (k === "close") return frmEdSchliessen();
  if (k === "art" && !FRME.laeuft){ FRME.art = b.dataset.id || "umformulieren"; FRME.karte = null; FRME.hinweis = ""; return frmEdMalen(); }
  if (k === "go"){ frmEdLauf(); return; }
  if (k === "stop"){ if (typeof frmStop === "function") frmStop(); return; }
  if (k === "take"){
    const t = typeof frmUebernehmen === "function" ? frmUebernehmen() : null;
    if (t == null) return;
    const ok = frmEdErsetzen(FRME.md, t, FRME.from, FRME.to);
    if (ok && typeof kiAusFormulierung === "function") FRME.uebernommen = kiAusFormulierung(FRME.art, t);
    FRME.karte = null; FRME.hinweis = ok ? "Übernommen: der neue Absatz steht im Editor." : "Der Editor nahm den Text nicht an.";
    return frmEdMalen();
  }
  if (k === "drop"){
    if (typeof frmVerwerfen === "function") frmVerwerfen();
    FRME.karte = null; FRME.hinweis = "Verworfen: der Absatz bleibt, wie er war.";
    return frmEdMalen();
  }
}

function frmEdKnopf(host, md){
  if (!host || typeof document === "undefined") return null;
  const b = document.createElement("button");
  b.type = "button"; b.className = "gw-editor-tool gw-frm-btn"; b.textContent = "Formulierungshilfe";
  b.title = "Absatz oder Auswahl mit dem Modell auf diesem Gerät überarbeiten";
  b.addEventListener("click", () => frmEdOeffnen(md));
  host.appendChild(b); return b;
}

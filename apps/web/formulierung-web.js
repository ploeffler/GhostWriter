/* ---------- Formulierungshilfe mit dem Modell im Browser (#1366, Q409) ----------
   Kern: ein Absatz rein, Text raus, Textvergleich vor dem Übernehmen. Das Modul spricht nur mit dem geladenen
   Modell (mdlGenerate) und rechnet den Vergleich; Erlaubnisse, Ablage und Freigabe prüft der Aufrufer.
   Übernommen wird nie von selbst: erst „Übernehmen“ ruft frmUebernehmen() und liefert den neuen Text. */
const FRM_ARTEN = [
  {id:"umformulieren", label:"Umformulieren", hinweis:"gleiche Bedeutung, andere Formulierung"},
  {id:"kuerzen", label:"Kürzen", hinweis:"etwa ein Viertel kürzer, ohne Inhalt zu verlieren"},
  {id:"rechtschreibung", label:"Rechtschreibung", hinweis:"nur Rechtschreibung, Grammatik und Zeichensetzung ändern"},
  {id:"zusammenfassen", label:"Zusammenfassen", hinweis:"auf die Kernaussage eindampfen"}
];
const FRM_MAX = 1200, FRM_MAXTOK = 400;
const FRM = {text:"", art:"umformulieren", alt:"", neu:"", laeuft:false, stop:false, fehler:"", gen:null, hinweis:""};
function frmNum(v){ return String(Math.round(Number(v) * 10) / 10).replace(".", ","); }
function frmArt(id){ return FRM_ARTEN.find(a => a.id === id) || FRM_ARTEN[0]; }
/* Ein Absatz: nicht leer, keine Leerzeile, nicht zu lang. Längere Texte gehören absatzweise durch. */
function frmPruef(text){
  const t = String(text == null ? "" : text);
  if (!t.trim()) return {ok:false, grund:"Der Absatz ist leer."};
  if (/\n[ \t]*\n/.test(t.trim())) return {ok:false, grund:"Bitte nur einen Absatz: der Text enthält eine Leerzeile."};
  if (t.length > FRM_MAX) return {ok:false, grund:"Bitte nur einen Absatz bis " + FRM_MAX + " Zeichen; für längere Texte absatzweise arbeiten."};
  return {ok:true, text:t.trim()};
}
function frmMessages(text, art){
  const a = frmArt(art);
  return [{role:"system", content:"Du überarbeitest genau einen Absatz eines Buchs auf Deutsch. Behalte Bedeutung, Zeitform, Stimme und Figuren; erfinde keine Fakten und lasse keine weg. Antworte nur mit dem neuen Absatz, ohne Erklärung, ohne Anführungszeichen und ohne Überschrift."},
    {role:"user", content:"AUFGABE: " + a.label + " (" + a.hinweis + ").\n\nABSATZ:\n" + String(text).trim()}];
}
/* Ausgabe auf den Absatz zurückführen: Blockmarken, Etikett und umschließende Anführungszeichen fallen weg. */
function frmSaeubern(out){
  let s = String(out == null ? "" : out).trim();
  const blk = s.match(/<<<NEU([\s\S]*?)NEU>>>/); if (blk) s = blk[1].trim();
  s = s.replace(/^(?:neu|ergebnis|vorschlag|umformuliert)\s*:\s*/i, "").trim();
  if (s.length > 1 && ((s.startsWith("„") && s.endsWith("“")) || (s.startsWith('"') && s.endsWith('"')))) s = s.slice(1, -1).trim();
  return s;
}
function frmZahlen(s){
  const t = String(s == null ? "" : s).trim();
  return {zeichen:t.length, woerter:(t.match(/[\p{L}\p{N}]+(?:[-'’][\p{L}\p{N}]+)*/gu) || []).length, saetze:(t.match(/[.!?]+(?=[\s"“”»)]|$)/g) || []).length};
}
/* Textvergleich: gemeinsamer Anfang und Schluss bleiben „gleich“, dazwischen steht „weg“ (alt) und „neu“.
   Bewusst kein Zeichen-Diff: für die Entscheidung vor dem Übernehmen zählt, was ersetzt wurde. */
function frmVergleich(alt, neu){
  const a = String(alt == null ? "" : alt).trim(), n = String(neu == null ? "" : neu).trim();
  const wa = a.split(/\s+/).filter(Boolean), wn = n.split(/\s+/).filter(Boolean);
  let i = 0; while (i < wa.length && i < wn.length && wa[i] === wn[i]) i++;
  let j = 0; while (j < wa.length - i && j < wn.length - i && wa[wa.length - 1 - j] === wn[wn.length - 1 - j]) j++;
  const teile = [];
  if (i) teile.push({t:"gleich", s:wa.slice(0, i).join(" ")});
  const weg = wa.slice(i, wa.length - j).join(" "), dazu = wn.slice(i, wn.length - j).join(" ");
  if (weg) teile.push({t:"weg", s:weg});
  if (dazu) teile.push({t:"neu", s:dazu});
  if (j) teile.push({t:"gleich", s:wa.slice(wa.length - j).join(" ")});
  return {gleich:a === n, alt:frmZahlen(a), neu:frmZahlen(n), teile, weg:!!weg, dazu:!!dazu};
}
/* Ein Lauf: Absatz und Art hinein, geprüfter Vorschlag heraus. `opts.onText` bekommt den Zwischenstand.
   Welcher Dienst antwortet, entscheidet dieselbe Kette wie an der Markierung (#1872): OpenHands zuerst, sonst
   die eingeschaltete Verbindung, zuletzt das Modell im Browser. Damit ist das Modell auf dem Gerät einer der
   Dienste und die Formulierungshilfe braucht keinen eigenen Weg. */
async function frmLauf(text, art, opts){
  const o = opts || {}, p = frmPruef(text);
  FRM.hinweis = "";
  if (!p.ok) return {ok:false, grund:p.grund};
  const weg = typeof markKiWeg === "function" ? markKiWeg() : "browser";
  if (weg === "openhands" || weg === "direkt"){
    FRM.alt = p.text; FRM.art = frmArt(art).id; FRM.neu = ""; FRM.fehler = ""; FRM.gen = null; FRM.laeuft = true; FRM.stop = false;
    try {
      const msgs = frmMessages(p.text, FRM.art);
      const r = await markKiZug(msgs[1].content, {system:msgs[0].content, art:"rewrite", maxTokens:o.maxTokens || FRM_MAXTOK});
      const neu = frmSaeubern(r.text);
      if (!neu) return {ok:false, grund:"Der Dienst hat keinen Text geliefert. Bitte erneut versuchen.", weg};
      if (neu === FRM.alt) return {ok:false, grund:"Der Vorschlag ist gleich dem Absatz; nichts zu übernehmen.", gleich:true, neu, weg};
      FRM.neu = neu;
      return {ok:true, alt:FRM.alt, neu, weg, vergleich:frmVergleich(FRM.alt, neu), abgebrochen:false};
    } catch (e) {
      FRM.fehler = (e && e.message) || String(e);
      return {ok:false, grund:"Der Vorschlag ist gescheitert: " + FRM.fehler, weg};
    } finally { FRM.laeuft = false; }
  }
  if (typeof mdlGenerate !== "function") return {ok:false, grund:"Ohne Modell im Browser gibt es keinen Vorschlag. Nutze den Chat mit GhostWriter."};
  if (!MDL.pipe) return {ok:false, grund:"Es ist kein Modell geladen. Lade zuerst unter „Modell im Browser“ eines."};
  FRM.alt = p.text; FRM.art = frmArt(art).id; FRM.neu = ""; FRM.fehler = ""; FRM.gen = null; FRM.laeuft = true; FRM.stop = false;
  try {
    const out = await mdlGenerate(frmMessages(p.text, FRM.art), t => { if (o.onText) o.onText(t); }, o.maxTokens || FRM_MAXTOK, {});
    FRM.gen = MDL.lastGen || null;
    const neu = frmSaeubern(out);
    if (!neu) return {ok:false, grund:FRM.stop ? "Angehalten." : "Das Modell hat keinen Text geliefert.", abgebrochen:!!FRM.stop};
    if (neu === FRM.alt) return {ok:false, grund:"Der Vorschlag ist gleich dem Absatz; nichts zu übernehmen.", gleich:true, neu};
    FRM.neu = neu;
    return {ok:true, alt:FRM.alt, neu, gen:FRM.gen, vergleich:frmVergleich(FRM.alt, neu), abgebrochen:!!FRM.stop};
  } catch (e) {
    FRM.fehler = (e && e.message) || String(e);
    return {ok:false, grund:FRM.stop ? "Angehalten." : "Der Vorschlag ist gescheitert: " + FRM.fehler, abgebrochen:!!FRM.stop};
  } finally { FRM.laeuft = false; }
}
function frmStop(){ if (!FRM.laeuft) return false; FRM.stop = true; try { MDL.abort && MDL.abort.interrupt(); } catch (e) {} return true; }
/* Übernehmen nur nach ausdrücklichem Aufruf (Klick) und nur für einen fertigen Vorschlag. */
function frmUebernehmen(){
  if (!FRM.neu || FRM.laeuft) return null;
  const t = FRM.neu;
  FRM.text = t; FRM.alt = t; FRM.neu = ""; FRM.gen = null; FRM.hinweis = "Übernommen: die neue Fassung steht im Feld.";
  return t;
}
function frmVerwerfen(){ if (FRM.laeuft) return false; FRM.neu = ""; FRM.gen = null; FRM.hinweis = "Verworfen: der Absatz bleibt, wie er war."; return true; }
function frmKarte(){
  if (!FRM.alt && !FRM.neu) return "";
  const teile = FRM.neu ? frmVergleich(FRM.alt, FRM.neu) : null, z = teile ? teile : null;
  const wort = s => esc(s).replace(/\n/g, "<br>");
  const diff = z ? z.teile.map(t => t.t === "gleich" ? wort(t.s) : t.t === "weg" ? `<del>${wort(t.s)}</del>` : `<ins>${wort(t.s)}</ins>`).join(" ") : "";
  const zahl = (a, b, name) => `<tr><td class="dim">${name}</td><td>${a}</td><td>${b}</td></tr>`;
  return `<section class="card" aria-label="Textvergleich"><b>Textvergleich vor dem Übernehmen</b>
    ${z ? `<table class="kv"><tr><td class="dim">Zahl</td><td class="dim">bisher</td><td class="dim">Vorschlag</td></tr>
      ${zahl(z.alt.zeichen, z.neu.zeichen, "Zeichen")}${zahl(z.alt.woerter, z.neu.woerter, "Wörter")}${zahl(z.alt.saetze, z.neu.saetze, "Sätze")}</table>
      <p class="dim" style="margin-top:8px">Ersetzt: <del>alt</del>, <ins>Vorschlag</ins>; gleicher Wortlaut bleibt stehen.</p>
      <p>${diff}</p>` : `<p class="dim">Noch kein Vorschlag.</p>`}
    ${FRM.neu ? `<div class="row" style="gap:8px;margin-top:8px"><button class="btn pri" data-frm="take">Übernehmen</button> <button class="btn" data-frm="drop">Verwerfen</button> <span class="dim">Übernommen wird nur nach diesem Klick.</span></div>` : ""}
  </section>`;
}
function formulierungView(){
  const art = FRM_ARTEN.map(a => `<button class="btn" data-frm="art" data-id="${a.id}" aria-pressed="${FRM.art === a.id}">${esc(a.label)}</button>`).join(" ");
  const z = FRM.gen ? `Lauf: ${FRM.gen.tokens == null ? "Token unbekannt" : FRM.gen.tokens + " Token (" + FRM.gen.tokensFrom + ")"}, ${FRM.gen.totalSec == null ? "Dauer unbekannt" : frmNum(FRM.gen.totalSec) + " s"}` : "";
  $("app").innerHTML = `<div class="one"><div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px"><b style="font-size:var(--font-20)">Formulierungshilfe</b><button class="btn" data-frm="back">Zurück</button></div>
    <p>Ein Absatz, eine Aufgabe, ein Vorschlag. Der Absatz geht nur an das Modell auf diesem Gerät; nichts wird hochgeladen.</p>
    <p class="dim">${esc(frmArt(FRM.art).label)}: ${esc(frmArt(FRM.art).hinweis)}.</p>
    <div class="row" style="gap:8px;margin-bottom:8px">${art}</div>
    <textarea id="frm-in" style="width:100%;min-height:180px" maxlength="${FRM_MAX + 200}" placeholder="Absatz einfügen …">${esc(FRM.text)}</textarea>
    <div class="row" style="gap:8px;margin-top:8px"><button class="btn pri" data-frm="go"${FRM.laeuft ? " disabled" : ""}>Vorschlag holen</button>${FRM.laeuft ? ' <button class="btn" data-frm="stop">Anhalten</button>' : ""}<span class="dim" id="frm-state">${esc(FRM.hinweis)}</span></div>
    ${FRM.hinweis && !FRM.neu ? `<p class="dim" id="frm-msg">${esc(FRM.hinweis)}</p>` : ""}
    ${z ? `<p class="dim">${esc(z)}</p>` : ""}
    ${frmKarte()}</div>`;
  window.scrollTo(0, 0);
}
GW_PORTS.views = Object.assign(GW_PORTS.views || {}, {formulierung:formulierungView});
document.addEventListener("click", async ev => {
  const b = ev.target.closest && ev.target.closest("[data-frm]"); if (!b) return; ev.preventDefault();
  const k = b.dataset.frm, feld = () => { const e = $("frm-in"); return e ? e.value : FRM.text; };
  if (k === "back") return modelView();
  if (k === "art" && !FRM.laeuft){ FRM.art = b.dataset.id; FRM.neu = ""; FRM.hinweis = ""; return formulierungView(); }
  if (k === "stop"){ frmStop(); return; }
  if (k === "take"){ const t = frmUebernehmen(); if (t == null) return; return formulierungView(); }
  if (k === "drop"){ frmVerwerfen(); return formulierungView(); }
  if (k === "go" && !FRM.laeuft){
    const r = await frmLauf(feld(), FRM.art, {onText:t => { const e = $("frm-state"); if (e) e.textContent = "Schreibt … " + t.length + " Zeichen"; }});
    FRM.hinweis = r.ok ? "" : (r.grund || "");
    return formulierungView();
  }
});

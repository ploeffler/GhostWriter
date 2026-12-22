/* ---------- Links zu den Diensten der KI-Verbindungen (#1747, Q473) ----------
   Je Art eine Zeile mit Startseite, Schlüssel anlegen, Nutzungsbedingungen und Datenschutz; bei OpenHands
   zusätzlich Kosten und Limits. Diese Tabelle ist die einzige Quelle: Übersicht der Verbindungen,
   Verbindungsliste und „Wer arbeitet für mich?“ lesen hier, der Connector-Katalog (#1715) kann sie
   wiederverwenden.
   Jede feste Adresse ist am 22.12.2026 gegen die Primärseite geprüft. Verlinkt wird nur https, nie mit
   Schlüssel oder Buchdaten in der Adresse. Eine OpenAI-kompatible Verbindung hat keinen festen Dienst:
   ihre eigene Adresse erscheint nur als Link, wenn sie mit https beginnt. */
const KIDL_GEPRUEFT = "2026-12-22";
const KIDL_SPALTEN = [
  ["start", "Startseite"],
  ["schluessel", "Schlüssel anlegen"],
  ["bedingungen", "Nutzungsbedingungen"],
  ["datenschutz", "Datenschutz"],
  ["kosten", "Kosten und Limits"]
];
const KIDL_DIENSTE = {
  openhands: {name:"OpenHands", start:"https://app.all-hands.dev/", schluessel:"https://app.all-hands.dev/settings/api-keys",
    bedingungen:"https://www.openhands.dev/tos", datenschutz:"https://www.openhands.dev/privacy",
    kosten:"https://www.openhands.dev/pricing"},
  anthropic: {name:"Claude (Anthropic)", start:"https://platform.claude.com/", schluessel:"https://platform.claude.com/keys/api-keys",
    bedingungen:"https://www.anthropic.com/legal/commercial-terms", datenschutz:"https://www.anthropic.com/legal/privacy"},
  google: {name:"Google (Gemini)", start:"https://aistudio.google.com/", schluessel:"https://aistudio.google.com/app/apikey",
    bedingungen:"https://ai.google.dev/gemini-api/terms", datenschutz:"https://policies.google.com/privacy"},
  openai: {name:"OpenAI", start:"https://platform.openai.com/", schluessel:"https://platform.openai.com/api-keys",
    bedingungen:"https://openai.com/policies/terms-of-use", datenschutz:"https://openai.com/policies/privacy-policy"},
  openai_compatible: {name:"OpenAI-kompatibel"}
};
const KIDL_HINWEIS_EIGEN = "Für einen eigenen Server gibt es keine festen Links. Die eigene Adresse erscheint nur als Link, wenn sie mit https beginnt.";
/* Art auflösen: unbekannte Arten gelten wie ein eigener Server (kein fester Dienst). */
function kidlDienst(type){
  const t = String(type || "");
  if (!t) return null;
  return KIDL_DIENSTE[t] || KIDL_DIENSTE.openai_compatible;
}
/* Nur https ohne Zugangsdaten in der Adresse; alles andere wird nicht verlinkt. */
function kidlHttps(url){
  const s = String(url || "").trim();
  if (!/^https:\/\//i.test(s)) return "";
  try {
    const u = new URL(s);
    if (u.protocol !== "https:" || u.username || u.password) return "";
    return s;
  } catch (e) { return ""; }
}
function kidlEigene(type){
  const t = String(type || "");
  return t === "openai_compatible" || (t && !KIDL_DIENSTE[t]);
}
/* Die Links einer Art in fester Reihenfolge. Leere oder unsichere Adressen fallen weg. */
function kidlLinks(type, o){
  o = o || {};
  const def = kidlDienst(type);
  if (!def) return [];
  const eigen = kidlEigene(type) ? kidlHttps(o.base_url) : "";
  const out = [];
  for (const sp of KIDL_SPALTEN){
    const url = kidlHttps(sp[0] === "start" && eigen ? eigen : def[sp[0]]);
    if (url) out.push({feld:sp[0], text:sp[0] === "start" && eigen ? "Eigene Adresse" : sp[1], url});
  }
  return out;
}
/* Warum eine eigene Adresse nicht verlinkt ist (leer, wenn alles erklärt ist). */
function kidlHinweis(type, o){
  o = o || {};
  if (!kidlDienst(type) || !kidlEigene(type)) return "";
  const base = String(o.base_url || "").trim();
  if (base) return kidlHttps(base) ? "" : "Die eigene Adresse wird nur verlinkt, wenn sie mit https beginnt.";
  return "Für einen eigenen Server gibt es keine festen Links; die eigene Adresse erscheint hier, sobald sie mit https beginnt.";
}
function kidlDatum(){
  const [j, m, t] = KIDL_GEPRUEFT.split("-");
  return `${t}.${m}.${j}`;
}
function kidlLink(url, text, o){
  o = o || {};
  const u = kidlHttps(url);
  if (!u) return "";
  const title = o.title ? ` title="${esc(o.title)}"` : "";
  return `<a class="link" href="${esc(u)}" target="_blank" rel="noopener noreferrer"${title}>${esc(text)}</a>`;
}
/* Die Linkzeile einer Verbindung für Übersicht und Liste. */
function kidlZeile(type, o){
  o = o || {};
  const def = kidlDienst(type), links = kidlLinks(type, o);
  const hinweis = kidlHinweis(type, o);
  if (!links.length && !hinweis) return "";
  const teile = links.map(l => kidlLink(l.url, l.text, {title:l.text + " – " + def.name}));
  const zeile = teile.length ? `<div style="font-size:var(--font-12);margin-top:2px">${teile.join(' <span class="dim">·</span> ')}</div>` : "";
  const note = hinweis ? `<div class="dim" style="font-size:var(--font-12)">${esc(hinweis)}</div>` : "";
  return zeile + note;
}
/* Die ganze Tabelle je Art, etwa für den Connector-Katalog (#1715) und die Anleitung. */
function kidlTabelle(o){
  o = o || {};
  const arten = o.arten || Object.keys(KIDL_DIENSTE);
  const kopf = `<tr><td class="dim">Dienst</td>${KIDL_SPALTEN.map(sp => `<td class="dim">${esc(sp[1])}</td>`).join("")}</tr>`;
  const rows = arten.map(t => {
    const def = kidlDienst(t);
    if (!def) return "";
    const links = Object.create(null);
    for (const l of kidlLinks(t, o)) links[l.feld] = l;
    return `<tr><td>${esc(def.name)}</td>${KIDL_SPALTEN.map(sp => `<td>${links[sp[0]] ? kidlLink(links[sp[0]].url, links[sp[0]].text) : '<span class="dim">–</span>'}</td>`).join("")}</tr>`;
  }).join("");
  const eigen = arten.some(t => kidlEigene(t)) ? `<p class="dim" style="margin:6px 0 0">${esc(KIDL_HINWEIS_EIGEN)}</p>` : "";
  return `<table class="kv">${kopf}${rows}</table><div class="dim" style="margin-top:4px">Adressen geprüft am ${esc(kidlDatum())}.</div>${eigen}`;
}

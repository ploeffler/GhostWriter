/* ---------- Connectoren: Katalog, Erlaubnisliste, Limits, Zuweisungen (#1715, B4) ----------
   Ein Connector ist ein MCP-Werkzeugdienst, keine KI-Verbindung. Die KI-Verbindung entscheidet, wer den
   Auftrag ausführt; der Connector liefert nur Werkzeuge dazu.

   Regeln, die hier gelten und nicht in der Ansicht:
   - Katalog statt freier Adresse (`connectoren-katalog-web.js`). Unbekannte Dienste laufen nicht.
   - Das Token liegt nur in diesem Browser (`gw_ai_connectoren`) und wird nie angezeigt; Meldungen nennen
     höchstens die letzten vier Zeichen.
   - Standard aus. Ohne Token, Erlaubnisliste und Tageslimit läuft nichts („ohne Limit kein Aufruf“).
   - Höchstens drei KI-Verbindungen je Connector; Standard keine. Bei OpenHands ist die Zuweisung nur
     Erlaubnis und Anzeige, die App richtet dort nichts ein.
   - `aufrufe_lauf` deckelt die Werkzeugaufrufe eines Laufs; das Tagesbudget kommt aus ai/budget-web.js
     und wird hier nur gelesen und über dessen Reservieren/Verbuchen geführt.
   - „Prüfen“ ruft ausschließlich `tools/list` auf, nie ein Modell. Ist CORS unbekannt oder verboten,
     bleibt der Dienst „nicht prüfbar“; die Vorprüfung aus Q467 setzt das Ergebnis über connectorCorsSetzen.
   - Werkzeugausgaben sind Hinweise, keine Belege. Sie werden nur im vorgegebenen Ausgabeformat verwertet. */
const GW_CONNECTOR_KEY = "gw_ai_connectoren";
const GW_CONNECTOR_GESAMT_KEY = "gw_ai_connectoren_gesamt";
const GW_CONNECTOR_MAX_ZW = 3;
const GW_CONNECTOR_PRUEF = Object.create(null);
const GW_CONNECTOR_CORS = Object.create(null);
/* Namen, die beim Dienst etwas ändern. Sie sind erlaubt, aber die Ansicht warnt vor ihnen. */
const GW_CONNECTOR_SCHREIBEND = /(^|[_\-\s])(create|update|delete|write|post|put|patch|remove|send|upload|insert|add|set|run|execute|publish|share|move|rename|edit|append|push|commit|merge|drop|generate|start|stop|pay|buy|order)([_\-\s]|$)/i;

/* Ablage wie beim Budget: `store` der App, sonst `localStorage`, sonst nur im Speicher (Tests, Vorschau). */
let GW_CONNECTOR_SPEICHER = null;
function connectorAblage(){
  try {
    if (typeof store === "object" && store && typeof store.get === "function" && typeof store.set === "function") return store;
  } catch (e) {}
  try {
    if (typeof localStorage === "object" && localStorage)
      return {get: k => localStorage.getItem(k), set: (k, v) => localStorage.setItem(k, v)};
  } catch (e) {}
  return {get: () => GW_CONNECTOR_SPEICHER, set: (k, v) => { GW_CONNECTOR_SPEICHER = v; }};
}
function connectorKatalog(id){
  const k = String(id || "");
  return GW_CONNECTOR_KATALOG.find(x => x && x.id === k) || null;
}
function connectorenKatalogListe(){ return GW_CONNECTOR_KATALOG.slice(); }
function connectorZahl(v){
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : null;
}
function connectorNamen(liste){
  const out = [];
  for (const x of Array.isArray(liste) ? liste : String(liste || "").split(",")){
    const name = String(x || "").trim();
    if (name && !out.includes(name)) out.push(name);
  }
  return out;
}
/* Eine gespeicherte Zeile in die erwartete Form bringen. */
function connectorNormal(c){
  c = c || {};
  const katalog = String(c.katalog || c.id || "");
  return {
    id: String(c.id || katalog),
    katalog,
    token: String(c.token || ""),
    erlaubnis: connectorNamen(c.erlaubnis),
    limit_aufrufe: connectorZahl(c.limit_aufrufe),
    limit_eur: connectorZahl(c.limit_eur),
    aufrufe_lauf: connectorZahl(c.aufrufe_lauf) || 0,
    an: c.an === true,
    zuweisungen: connectorNamen(c.zuweisungen).slice(0, GW_CONNECTOR_MAX_ZW)
  };
}
function connectorenLaden(){
  let roh = null;
  try { roh = JSON.parse(connectorAblage().get(GW_CONNECTOR_KEY) || "[]"); } catch (e) { roh = null; }
  if (!Array.isArray(roh)) roh = [];
  return roh.filter(c => c && typeof c === "object" && !Array.isArray(c)).map(connectorNormal);
}
function connectorenSpeichern(liste){
  const out = (Array.isArray(liste) ? liste : []).map(connectorNormal);
  try { connectorAblage().set(GW_CONNECTOR_KEY, JSON.stringify(out)); } catch (e) {}
  return out;
}
/* Neuer Connector aus dem Katalog: aus, ohne Token, ohne Erlaubnisliste, ohne Limit. */
function connectorNeu(katalogId){
  const k = connectorKatalog(katalogId);
  if (!k) throw {code:"ai_connector", message:"Unbekannter Connector: „" + String(katalogId || "") + "“ steht nicht im Katalog."};
  return connectorNormal({id:k.id, katalog:k.id});
}
function connectorAnlegen(katalogId){
  const k = connectorKatalog(katalogId);
  if (!k) throw {code:"ai_connector", message:"Unbekannter Connector: „" + String(katalogId || "") + "“ steht nicht im Katalog."};
  if (k.verfuegbar === false)
    throw {code:"ai_connector", message:"„" + k.name + "“ ist in dieser Fassung nicht nutzbar: " + (k.grund || "OAuth fehlt.")};
  const liste = connectorenLaden();
  if (liste.some(c => c.id === k.id))
    throw {code:"ai_connector", message:"Der Connector „" + k.id + "“ ist bereits angelegt."};
  const c = connectorNeu(k.id);
  liste.push(c);
  connectorenSpeichern(liste);
  return c;
}
function connectorEntfernen(id){
  const k = String(id || ""), liste = connectorenLaden().filter(c => c.id !== k);
  connectorenSpeichern(liste);
  return liste;
}
function connectorFinden(id){ return connectorenLaden().find(c => c.id === String(id || "")) || null; }
/* Speichern einer Zeile: ersetzt sie in der Ablage, legt sie bei Bedarf an. */
function connectorSichern(c){
  const zeile = connectorNormal(c), liste = connectorenLaden(), i = liste.findIndex(x => x.id === zeile.id);
  if (i >= 0) liste[i] = zeile; else liste.push(zeile);
  connectorenSpeichern(liste);
  return zeile;
}

/* Token: setzen, löschen, maskieren. Der Wert verlässt diese Datei nur als Maskierung. */
function connectorTokenSetzen(c, token){
  c = connectorNormal(c);
  c.token = String(token || "").trim();
  return connectorSichern(c);
}
function connectorTokenLoeschen(c){
  c = connectorNormal(c);
  c.token = "";
  return connectorSichern(c);
}
function connectorTokenMaske(c){
  const t = String((c && c.token) || "");
  if (!t) return "";
  if (t.length <= 4) return "gespeichert (nur in diesem Browser)";
  return "•••• " + t.slice(-4);
}
function connectorTokenDa(c){ return !!String((c && c.token) || ""); }
/* Meldungen dürfen kein Token tragen, auch wenn ein Fehlertext es enthielte. */
function connectorOhneToken(text, c){
  const t = String((c && c.token) || "");
  const s = String(text || "");
  return t ? s.split(t).join(connectorTokenMaske(c) || "gespeichert") : s;
}

/* Erlaubnisliste: nur genannte Werkzeuge laufen. Leer heißt „kein Werkzeug“, nicht „alle“. */
function connectorErlaubnisSetzen(c, liste){
  c = connectorNormal(c);
  c.erlaubnis = connectorNamen(liste);
  return connectorSichern(c);
}
function connectorWerkzeugErlaubt(c, name){
  const n = String(name || "").trim();
  if (!n) return false;
  return (Array.isArray(c && c.erlaubnis) ? c.erlaubnis : []).includes(n);
}
function connectorWerkzeugeFiltern(c, namen){
  return (Array.isArray(namen) ? namen : []).filter(n => connectorWerkzeugErlaubt(c, n));
}
function connectorSchreibend(name){ return GW_CONNECTOR_SCHREIBEND.test(String(name || "")); }
function connectorErlaubnisWarnung(c){
  const liste = Array.isArray(c && c.erlaubnis) ? c.erlaubnis : [];
  const schreibend = liste.filter(connectorSchreibend);
  const teile = [];
  if (!liste.length) teile.push("Die Erlaubnisliste ist leer. Ohne Werkzeug läuft nichts; trage mindestens einen Namen ein.");
  if (schreibend.length) teile.push("Achtung, diese Werkzeuge ändern etwas beim Dienst: " + schreibend.join(", ") + ". Nur eintragen, wenn du das willst.");
  return {leer:!liste.length, schreibend, text:teile.join(" ")};
}

/* Zuweisung Connector → KI-Verbindung: Standard keine, höchstens drei. */
function connectorZuweisen(c, verbindungId){
  c = connectorNormal(c);
  const id = String(verbindungId || "").trim();
  if (!id) throw {code:"ai_connector", message:"Bitte eine KI-Verbindung wählen."};
  if (c.zuweisungen.includes(id)) return c;
  if (c.zuweisungen.length >= GW_CONNECTOR_MAX_ZW)
    throw {code:"ai_connector", message:"Höchstens drei KI-Verbindungen je Connector. Nimm zuerst eine Zuweisung zurück."};
  c.zuweisungen.push(id);
  return connectorSichern(c);
}
function connectorZuweisungEntfernen(c, verbindungId){
  c = connectorNormal(c);
  const id = String(verbindungId || "").trim();
  c.zuweisungen = c.zuweisungen.filter(x => x !== id);
  return connectorSichern(c);
}
function connectorZuweisungText(c){
  const liste = Array.isArray(c && c.zuweisungen) ? c.zuweisungen : [];
  return liste.length ? liste.join(", ") : "keine Zuweisung (Standard)";
}
/* Bei OpenHands ist die Zuweisung nur Erlaubnis und Anzeige; dort wird nichts eingerichtet. */
function connectorZuweisungHinweis(verbindung){
  return verbindung && verbindung.type === "openhands"
    ? "OpenHands: Die Zuweisung ist nur Erlaubnis und Anzeige; die App richtet dort nichts ein."
    : "";
}

/* Tagesbudget: dieselbe Ablage und dieselben Regeln wie ai/budget-web.js, nur gelesen und aufgerufen.
   Ein Connector zählt einen Werkzeugaufruf als einen Lauf; Euro ist eine Näherung wie dort. */
function connectorBudgetZeile(c){
  const k = connectorKatalog(c && c.katalog);
  return {id:"connector:" + String(c.id || ""), name:String((k && k.name) || c.id || "Connector"), type:"connector",
    limit_runs:c.limit_aufrufe, limit_eur:c.limit_eur};
}
function connectorBudget(c, jetzt){
  if (typeof budgetZustand !== "function") return null;
  return budgetZustand(connectorBudgetZeile(c), jetzt);
}
function connectorNutzung(c, jetzt){
  const b = connectorBudget(c, jetzt);
  const aufrufe = b ? b.runs : 0, eur = b ? b.eur : 0;
  const teile = [b && b.limitRuns != null ? aufrufe + " von " + b.limitRuns + " Aufrufen" : aufrufe + (aufrufe === 1 ? " Aufruf" : " Aufrufe")];
  if (b && b.limitEur != null) teile.push("≈ " + connectorEurText(eur) + " von " + connectorEurText(b.limitEur));
  return {aufrufe, eur, limitAufrufe:b ? b.limitRuns : null, limitEur:b ? b.limitEur : null,
    text:"Nutzung heute: " + teile.join(", ")};
}
function connectorEurText(v){
  if (typeof budgetEurText === "function") return budgetEurText(v);
  return String((Math.round((Number(v) || 0) * 100) / 100).toFixed(2)).replace(".", ",") + " €";
}
/* Zustand in den fünf Namen der Oberfläche: aus, Limit fehlt, Limit erreicht, Anmeldung nötig, bereit.
   Dazu „nicht verfügbar“ (OAuth-Dienst) und „Erlaubnis fehlt“ als eigene Warnung. */
function connectorZustand(c, jetzt){
  const k = connectorKatalog(c && c.katalog);
  if (!k) return {state:"nicht-verfuegbar", tone:"idle", text:"nicht im Katalog",
    why:"Dieser Dienst steht nicht im Katalog. Lege ihn neu an oder entferne ihn."};
  if (k.verfuegbar === false) return {state:"nicht-verfuegbar", tone:"idle", text:"nicht verfügbar",
    why:k.grund || "Dieser Dienst ist in dieser Fassung nicht nutzbar."};
  if (!c.an) return {state:"aus", tone:"idle", text:"aus", why:"Der Hauptschalter ist aus. Standard ist aus."};
  if (k.auth === "token" && !connectorTokenDa(c)) return {state:"anmeldung-noetig", tone:"warn", text:"Anmeldung nötig",
    why:"Trage das Token ein; es bleibt in diesem Browser."};
  if (!(Array.isArray(c.erlaubnis) ? c.erlaubnis : []).length) return {state:"erlaubnis-fehlt", tone:"warn", text:"Erlaubnisliste fehlt",
    why:"Ohne Erlaubnisliste läuft kein Werkzeug. Trage mindestens einen Werkzeugnamen ein."};
  if (!c.limit_aufrufe && !c.limit_eur) return {state:"limit-fehlt", tone:"warn", text:"Limit fehlt",
    why:"Ohne Limit startet kein Aufruf. Trage ein Tageslimit in Aufrufen oder Euro ein."};
  const b = connectorBudget(c, jetzt);
  if (b && b.erreicht) return {state:"limit-erreicht", tone:"warn", text:"Limit erreicht", why:b.why || b.text};
  return {state:"bereit", tone:"ok", text:"bereit", why:""};
}

/* Gesamtlimit über alle Connectoren. Ohne Eintrag gilt nur das Limit je Connector. */
function connectorenGesamtLaden(){
  let o = null;
  try { o = JSON.parse(connectorAblage().get(GW_CONNECTOR_GESAMT_KEY) || "null"); } catch (e) { o = null; }
  if (!o || typeof o !== "object" || Array.isArray(o)) o = {};
  return {limit_aufrufe:connectorZahl(o.limit_aufrufe), limit_eur:connectorZahl(o.limit_eur)};
}
function connectorenGesamtSetzen(o){
  const g = {limit_aufrufe:connectorZahl(o && o.limit_aufrufe), limit_eur:connectorZahl(o && o.limit_eur)};
  try { connectorAblage().set(GW_CONNECTOR_GESAMT_KEY, JSON.stringify(g)); } catch (e) {}
  return g;
}
function connectorenGesamtZustand(jetzt){
  const g = connectorenGesamtLaden(), liste = connectorenLaden();
  let aufrufe = 0, eur = 0;
  for (const c of liste){
    const b = connectorBudget(c, jetzt);
    if (b){ aufrufe += b.runs; eur += b.eur; }
  }
  eur = Math.round(eur * 100) / 100;
  const voll = (g.limit_aufrufe != null && aufrufe >= g.limit_aufrufe) || (g.limit_eur != null && eur >= g.limit_eur);
  const teile = [g.limit_aufrufe != null ? aufrufe + " von " + g.limit_aufrufe + " Aufrufen" : aufrufe + " Aufrufe"];
  if (g.limit_eur != null) teile.push("≈ " + connectorEurText(eur) + " von " + connectorEurText(g.limit_eur));
  return {aufrufe, eur, limitAufrufe:g.limit_aufrufe, limitEur:g.limit_eur, erreicht:voll,
    text:"Nutzung heute gesamt: " + teile.join(", ")};
}

/* Reservieren und Verbuchen: der Tageszähler zählt sofort, damit zwei Läufe das Limit nicht überschreiten. */
function connectorReservieren(c, o){
  o = o || {};
  if (typeof budgetReservieren !== "function")
    throw {code:"ai_connector", message:"Das Budget ist nicht geladen; ein Aufruf ist nicht möglich."};
  const z = connectorZustand(c, o.jetzt);
  if (z.state !== "bereit") throw {code:"ai_connector", message:z.why || z.text};
  const g = connectorenGesamtLaden(), res = {id:String(c.id || ""), connector:null, gesamt:null};
  try {
    if (g.limit_aufrufe || g.limit_eur)
      res.gesamt = budgetReservieren({id:"connector:gesamt", name:"Connectoren gesamt", type:"connector",
        limit_runs:g.limit_aufrufe, limit_eur:g.limit_eur}, {jetzt:o.jetzt, kosten:o.kosten});
    res.connector = budgetReservieren(connectorBudgetZeile(c), {jetzt:o.jetzt, kosten:o.kosten});
  } catch (e){
    if (res.gesamt) budgetFreigeben(res.gesamt, {jetzt:o.jetzt});
    throw e;
  }
  res.token = res.connector.token;
  return res;
}
function connectorVerbuchen(res, o){
  if (!res || !res.connector) return false;
  const ok = budgetVerbuchen(res.connector, o || {});
  if (res.gesamt) budgetVerbuchen(res.gesamt, o || {});
  return ok;
}
function connectorFreigeben(res, o){
  if (!res) return false;
  if (res.connector) budgetFreigeben(res.connector, o || {});
  if (res.gesamt) budgetFreigeben(res.gesamt, o || {});
  return !!(res.connector || res.gesamt);
}

/* Aufrufe je Lauf: ein Zähler, der mit dem Lauf beginnt und danach verfällt. 0 heißt „kein Deckel“. */
function connectorLauf(c){ return {id:String((c && c.id) || ""), max:Number(c && c.aufrufe_lauf) || 0, count:0}; }
function connectorLaufErlaubt(lauf){ return !lauf || !lauf.max || lauf.count < lauf.max; }
function connectorLaufZaehlen(lauf){
  if (!lauf) return 0;
  if (!connectorLaufErlaubt(lauf))
    throw {code:"ai_connector", message:"Aufrufe je Lauf erreicht (" + lauf.max + "). Der Lauf endet ohne weitere Werkzeuge."};
  lauf.count += 1;
  return lauf.count;
}
/* Darf dieses Werkzeug in diesem Lauf laufen? Nennt den Grund im Klartext, ohne etwas zu starten. */
function connectorAufrufErlaubt(c, name, lauf, jetzt){
  const z = connectorZustand(c, jetzt);
  if (z.state !== "bereit") return {ok:false, grund:z.text, text:z.why || z.text};
  if (!connectorWerkzeugErlaubt(c, name))
    return {ok:false, grund:"nicht erlaubt", text:"Das Werkzeug „" + String(name || "") + "“ steht nicht in der Erlaubnisliste."};
  if (!connectorLaufErlaubt(lauf))
    return {ok:false, grund:"Lauf gedeckelt", text:"Aufrufe je Lauf erreicht (" + lauf.max + ")."};
  return {ok:true, grund:"", text:""};
}

/* Prüfen: nur `tools/list`, kein Modellaufruf. Das Ergebnis wird je Connector gemerkt (für die Ansicht). */
function connectorCorsStand(k){
  if (!k) return null;
  const id = String(k.id || "");
  return Object.prototype.hasOwnProperty.call(GW_CONNECTOR_CORS, id) ? GW_CONNECTOR_CORS[id] : k.cors_tools_list;
}
function connectorCorsSetzen(id, wert){
  GW_CONNECTOR_CORS[String(id || "")] = wert === true ? true : wert === false ? false : null;
  return connectorCorsStand(connectorKatalog(id));
}
function connectorPruefAnfrage(c){
  const k = connectorKatalog(c && c.katalog);
  if (!k || !k.mcp_url) return null;
  const headers = {"content-type":"application/json", "accept":"application/json, text/event-stream"};
  let url = k.mcp_url;
  if (k.auth === "token" && c.token){
    if (k.auth_art === "query"){
      url += (url.includes("?") ? "&" : "?") + String(k.auth_query || "api_key") + "=" + encodeURIComponent(c.token);
    } else {
      headers[k.auth_header || "Authorization"] = String(k.auth_prefix || "") + c.token;
    }
  }
  return {url, method:"POST", headers,
    body:JSON.stringify({jsonrpc:"2.0", id:"tools-list", method:"tools/list", params:{}})};
}
function connectorWerkzeugListe(daten){
  const r = daten && (daten.result || daten);
  const liste = r && Array.isArray(r.tools) ? r.tools : [];
  return liste.map(t => typeof t === "string" ? t : String((t && t.name) || "")).filter(Boolean);
}
function connectorPruefStand(id){ return GW_CONNECTOR_PRUEF[String(id || "")] || null; }
async function connectorPruefen(c, o){
  o = o || {};
  const k = connectorKatalog(c && c.katalog);
  const merken = stand => { GW_CONNECTOR_PRUEF[String(c.id || "")] = stand; return stand; };
  if (!k) return merken({ok:false, state:"nicht-verfuegbar", free:true, text:"Dieser Dienst steht nicht im Katalog."});
  if (k.verfuegbar === false) return merken({ok:false, state:"nicht-verfuegbar", free:true,
    text:k.grund || "Dieser Dienst ist in dieser Fassung nicht nutzbar."});
  if (k.auth === "token" && !connectorTokenDa(c)) return merken({ok:false, state:"anmeldung-noetig", free:true,
    text:"Anmeldung nötig: Trage zuerst das Token ein."});
  const cors = o.cors === undefined ? connectorCorsStand(k) : o.cors;
  if (cors === false) return merken({ok:false, state:"nicht-pruefbar", free:true,
    text:"Nicht prüfbar: Der Dienst erlaubt tools/list nicht aus dem Browser (CORS)."});
  const anfrage = connectorPruefAnfrage(c);
  if (!anfrage) return merken({ok:false, state:"nicht-pruefbar", free:true, text:"Nicht prüfbar: Dem Katalog fehlt die Adresse."});
  const f = o.fetch || (typeof fetch === "function" ? fetch : null);
  if (!f) return merken({ok:false, state:"nicht-pruefbar", free:true, text:"Nicht prüfbar: In dieser Umgebung fehlt fetch."});
  try {
    const res = await f(anfrage.url, {method:anfrage.method, headers:anfrage.headers, body:anfrage.body});
    if (res && (res.status === 401 || res.status === 403)) return merken({ok:false, state:"anmeldung-noetig", free:true,
      text:"Anmeldung nötig: Der Dienst hat das Token abgelehnt (HTTP " + res.status + ")."});
    if (!res || res.ok === false) return merken({ok:false, state:"nicht-erreichbar", free:true,
      text:"Nicht erreichbar: Der Dienst antwortet mit HTTP " + ((res && res.status) || "?") + "."});
    const daten = typeof res.json === "function" ? await res.json() : res;
    const tools = connectorWerkzeugListe(daten);
    if (!daten || (daten.result === undefined && daten.tools === undefined))
      return merken({ok:false, state:"nicht-erreichbar", free:true,
        text:"Der Dienst antwortet, aber nicht mit einer MCP-Werkzeugliste."});
    return merken({ok:true, state:"ok", free:true, cors:true, tools, count:tools.length,
      text:"Geprüft ohne Modellaufruf: " + tools.length + (tools.length === 1 ? " Werkzeug" : " Werkzeuge") + " gefunden."});
  } catch (e){
    return merken({ok:false, state:"nicht-pruefbar", free:true,
      text:connectorOhneToken("Nicht prüfbar: Der Dienst ist aus dem Browser nicht erreichbar (CORS oder Netz).", c)});
  }
}
function connectorPruefText(c){
  const st = connectorPruefStand(c && c.id);
  return st ? st.text : "Noch nicht geprüft.";
}

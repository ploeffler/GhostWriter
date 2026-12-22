/* ---------- Connectoren im Lauf: anbieterseitiger MCP-Aufruf (#1716, Q475, B5) ----------
   Der Anbieter (Claude, später OpenAI) ruft den MCP-Server selbst auf; das Token geht als
   `authorization_token` (Claude) bzw. `authorization` (OpenAI) mit. Diese Datei baut nur den Anteil der
   Anfrage und führt das Protokoll. Sie ersetzt keine Ansicht und keinen Anschluss.

   Regeln, die hier gelten und nicht in der Ansicht:
   - Nur zugewiesene Connectoren (`zuweisungen` nennt die KI-Verbindung), höchstens drei je Anfrage.
   - Hauptschalter, Token, Erlaubnisliste und Tageslimit kommen aus ai/connectoren-web.js. Ist einer der
     Punkte nicht erfüllt, wird der Connector nicht mitgeschickt – ein Limit von 0 ist „aus“.
   - Die Erlaubnisliste wird zur Werkzeugliste der Anfrage: `default_config.enabled:false` plus
     `configs` nur für die erlaubten Namen. Ein unbekanntes Werkzeug steht damit nicht in der Anfrage und
     wird im Protokoll abgelehnt, falls der Anbieter es doch nennt.
   - Budget wird je Connector vor der Anfrage reserviert und danach verbucht oder freigegeben.
   - Werkzeug-Ausgaben sind unvertrauenswürdig. Verwertet wird nur die feste Antwortform (Text bzw. das
     geforderte JSON-Schema), nie der Inhalt eines `mcp_tool_result`.
   - Das Protokoll nennt Zeit, Connector, Werkzeug, Erfolg und Grund – nie ein Token.
   - Ob Werkzeuge und strukturierte Ausgabe zusammen funktionieren, ist bei keinem Anbieter belegt
     (Q442, Q467). Darum ist der Rückfall ohne Werkzeuge Pflicht: `fallbackOhneWerkzeuge` streicht die
     Werkzeugfelder, gibt die Reservierung frei und schreibt den Grund ins Protokoll.

   Schnittstelle (Vertrag für Q476, feste Namen und Formen):
   - `buildMcpTools(provider, cfg)` → `{tools, protokoll, release(erfolg), leer}`
     `tools`: `{body, headers, server, pruef}`; `body` wird in die Anfrage übernommen, `headers` in die
     Köpfe, `server` nennt die Servernamen, `pruef` die Erlaubnis je Server für die Antwortprüfung.
     `cfg`: `{verbindung, connectoren?, jetzt?, kosten?}`.
   - `fallbackOhneWerkzeuge(run, o)` → `{run, tools, grund}`; streicht die Werkzeuge und gibt Reserven frei.
   - Protokollzeile: `{zeit, connector, werkzeug, ok, grund}`.
   - `mcpAntwortAufrufe(payload)` und `mcpAufrufePruefen(aufrufe, tools)` prüfen die Antwort;
     `mcpFormVerwerten(aus, o)` liest nur die feste Form. */
const GW_MCP_BETA = "mcp-client-2025-11-20";
const GW_MCP_MAX_SERVER = 3;
const GW_MCP_ZEIT_MS = 120000;
const GW_MCP_PROTOKOLL_MAX = 50;
const GW_MCP_ANBIETER = Object.freeze(["anthropic", "openai"]);

function mcpZeit(jetzt){
  const d = jetzt === undefined || jetzt === null ? new Date() : new Date(jetzt);
  return isNaN(d.getTime()) ? "" : d.toISOString();
}
function mcpProtokollZeile(connector, werkzeug, ok, grund){
  return {zeit:mcpZeit(), connector:String(connector || ""), werkzeug:String(werkzeug || ""),
    ok:ok === true, grund:String(grund || "")};
}
function mcpAnhaengen(protokoll, zeile){
  if (!Array.isArray(protokoll)) return zeile;
  protokoll.push(zeile);
  while (protokoll.length > GW_MCP_PROTOKOLL_MAX) protokoll.shift();
  return zeile;
}
/* Servernamen: kurze ASCII-Namen aus Buchstaben, Ziffern, Bindestrich und Unterstrich; Claude lehnt
   Doppelpunkte und lange Namen ab. */
function mcpServerName(id){
  const name = String(id || "").replace(/[^A-Za-z0-9_-]/g, "-").replace(/-+/g, "-").slice(0, 40);
  return name || "connector";
}
function mcpOhneToken(text, tokens){
  let s = String(text == null ? "" : text);
  for (const t of Array.isArray(tokens) ? tokens : []){
    const wert = String(t || "");
    if (wert.length >= 4) s = s.split(wert).join("***");
  }
  return s;
}
/* Zugewiesene Connectoren dieser KI-Verbindung; ohne Verbindung läuft nichts. */
function mcpZugewiesen(verbindung, o){
  o = o || {};
  const vid = String((verbindung && verbindung.id) || verbindung || "").trim();
  if (!vid) return [];
  const liste = Array.isArray(o.connectoren) ? o.connectoren
    : (typeof connectorenLaden === "function" ? connectorenLaden() : []);
  const out = [], gesehen = Object.create(null);
  for (const c of liste){
    if (!c || !Array.isArray(c.zuweisungen) || !c.zuweisungen.includes(vid)) continue;
    const id = String(c.id || "");
    if (gesehen[id]) continue;
    gesehen[id] = true;
    out.push(c);
  }
  return out;
}
/* Auswahl in „bereit“ und „abgelehnt“; jeder abgelehnte Connector bekommt eine Protokollzeile mit Grund. */
function mcpAuswahl(verbindung, o){
  o = o || {};
  const bereit = [], abgelehnt = [], tokens = [];
  for (const c of mcpZugewiesen(verbindung, o)){
    if (c.token) tokens.push(c.token);
    const k = typeof connectorKatalog === "function" ? connectorKatalog(c.katalog) : null;
    if (!k){ abgelehnt.push({c, grund:"nicht im Katalog"}); continue; }
    if (k.verfuegbar === false){ abgelehnt.push({c, grund:"nicht verfügbar"}); continue; }
    const z = typeof connectorZustand === "function" ? connectorZustand(c, o.jetzt)
      : {state:"unbekannt", text:"nicht geprüft", why:""};
    if (z.state !== "bereit"){
      const grund = z.state === "limit-fehlt" ? "Limit 0 = aus"
        : z.state === "limit-erreicht" ? "Limit erschöpft"
        : (z.state || z.text || "nicht bereit");
      abgelehnt.push({c, grund});
      continue;
    }
    if (bereit.length >= GW_MCP_MAX_SERVER){ abgelehnt.push({c, grund:"höchstens drei"}); continue; }
    bereit.push({c, k});
  }
  return {bereit, abgelehnt, tokens};
}
/* Anfrageanteil je Anbieter. Claude: `mcp_servers` plus `mcp_toolset` mit Erlaubnisliste und Beta-Kopf.
   OpenAI: ein `mcp`-Werkzeug je Server, Erlaubnisliste als `allowed_tools`, kein Beta-Kopf. */
function mcpAnfrageAnteil(provider, c, k, stelle){
  const name = mcpServerName(c.id), erlaubnis = Array.isArray(c.erlaubnis) ? c.erlaubnis.slice() : [];
  const configs = {};
  for (const w of erlaubnis) configs[w] = {enabled:true};
  if (provider === "anthropic"){
    stelle.server.push({type:"url", url:k.mcp_url, name, authorization_token:c.token});
    stelle.tools.push({type:"mcp_toolset", mcp_server_name:name,
      default_config:{enabled:false}, configs});
    stelle.headers["anthropic-beta"] = GW_MCP_BETA;
    return {name, connector:String(c.id || ""), erlaubnis, max:Number(c.aufrufe_lauf) || 0};
  }
  if (provider === "openai"){
    /* `authorization` ist das Token selbst; OpenAI setzt `Bearer` beim Aufruf davor. */
    stelle.tools.push({type:"mcp", server_label:name, server_url:k.mcp_url, allowed_tools:erlaubnis,
      require_approval:"never", authorization:c.token});
    return {name, connector:String(c.id || ""), erlaubnis, max:Number(c.aufrufe_lauf) || 0};
  }
  return null;
}
/* Die Schnittstelle: Werkzeugfelder, Protokoll und das Freigeben/Verbuchen der Reserven. */
function buildMcpTools(provider, cfg){
  cfg = cfg || {};
  const p = String(provider || "").trim().toLowerCase();
  const auswahl = mcpAuswahl(cfg.verbindung, cfg);
  const protokoll = [];
  const tokens = auswahl.tokens.slice();
  const stelle = {server:[], tools:[], headers:{}};
  const reservierungen = [], pruef = {};
  for (const a of auswahl.abgelehnt)
    mcpAnhaengen(protokoll, mcpProtokollZeile(a.c.id, "", false, a.grund));
  if (GW_MCP_ANBIETER.indexOf(p) < 0)
    return {tools:{body:{}, headers:{}, server:[], pruef:{}}, protokoll, release:() => false, leer:true};
  for (const {c, k} of auswahl.bereit){
    let res;
    try {
      res = typeof connectorReservieren === "function"
        ? connectorReservieren(c, {jetzt:cfg.jetzt, kosten:cfg.kosten})
        : null;
    } catch (e){
      mcpAnhaengen(protokoll, mcpProtokollZeile(c.id, "", false,
        mcpOhneToken((e && e.message) || "Limit erschöpft", tokens)));
      continue;
    }
    const eintrag = mcpAnfrageAnteil(p, c, k, stelle);
    if (!eintrag){
      if (res && typeof connectorFreigeben === "function") connectorFreigeben(res, {jetzt:cfg.jetzt});
      mcpAnhaengen(protokoll, mcpProtokollZeile(c.id, "", false, "Anbieter ohne MCP"));
      continue;
    }
    reservierungen.push({c, res});
    pruef[eintrag.name] = {connector:eintrag.connector, erlaubnis:eintrag.erlaubnis, max:eintrag.max};
    for (const w of eintrag.erlaubnis)
      mcpAnhaengen(protokoll, mcpProtokollZeile(c.id, w, true, "bereitgestellt"));
  }
  const body = {};
  if (p === "anthropic" && stelle.server.length){
    body.mcp_servers = stelle.server;
    body.tools = stelle.tools;
  } else if (p === "openai" && stelle.tools.length){
    body.tools = stelle.tools;
  }
  const leer = !Object.keys(body).length;
  let offen = !leer;
  const release = erfolg => {
    if (!offen) return false;
    offen = false;
    for (const r of reservierungen){
      if (erfolg === true){ if (typeof connectorVerbuchen === "function") connectorVerbuchen(r.res, {jetzt:cfg.jetzt}); }
      else if (typeof connectorFreigeben === "function") connectorFreigeben(r.res, {jetzt:cfg.jetzt});
    }
    return reservierungen.length > 0;
  };
  if (leer){
    for (const r of reservierungen) if (typeof connectorFreigeben === "function") connectorFreigeben(r.res, {jetzt:cfg.jetzt});
  }
  return {tools:{body, headers:stelle.headers, server:Object.keys(pruef), pruef},
    protokoll, release, leer, redact:text => mcpOhneToken(text, tokens)};
}
/* Warum der Rückfall greift, in Worten. */
function mcpRueckfallGrund(run, o){
  o = o || {};
  if (o.grund) return String(o.grund);
  const msg = String((run && (run.werkzeug_grund || run.message)) || ""), cls = String((run && run.error_class) || "");
  if (/Zeitüberschreitung|timeout|abort/i.test(msg)) return "Zeitüberschreitung";
  if (/Limit|Budget|Guthaben/i.test(msg) || cls === "budget" || cls === "quota") return "Limit erschöpft";
  if (/nicht erlaubt|unbekannt/i.test(msg)) return "Werkzeug nicht erlaubt";
  if (/Form|Schema|JSON/i.test(msg) || cls === "invalid") return "Form verletzt";
  if (run && run.status === "error") return "Fehler";
  return "";
}
/* Rückfall ohne Werkzeuge: Werkzeugfelder streichen, Reserven freigeben, Grund ins Protokoll. */
function fallbackOhneWerkzeuge(run, o){
  o = o || {};
  const grund = mcpRueckfallGrund(run, o) || "Fehler";
  if (run && typeof run === "object"){
    run.ohne_werkzeuge = true;
    run.werkzeug_grund = grund;
    if (!Array.isArray(run.protokoll)) run.protokoll = [];
    mcpAnhaengen(run.protokoll, mcpProtokollZeile(o.connector || "", "", false,
      "Rückfall ohne Werkzeuge: " + grund));
  }
  if (o.mcp && typeof o.mcp.release === "function") o.mcp.release(false);
  return {run, tools:{body:{}, headers:{}, server:[], pruef:{}}, grund};
}
/* Werkzeugaufrufe aus der Antwort; Ausgaben selbst werden nicht übernommen. */
function mcpAntwortAufrufe(payload){
  const blocks = Array.isArray(payload) ? payload
    : (payload && Array.isArray(payload.content) ? payload.content : []);
  const ergebnis = Object.create(null), aufrufe = [];
  for (const b of blocks){
    if (b && b.type === "mcp_tool_result" && b.tool_use_id) ergebnis[String(b.tool_use_id)] = b;
  }
  for (const b of blocks){
    if (!b || b.type !== "mcp_tool_use") continue;
    const r = ergebnis[String(b.id || "")];
    aufrufe.push({connector:String(b.server_name || ""), werkzeug:String(b.name || ""),
      ok:r ? r.is_error !== true : true,
      grund:r ? (r.is_error === true ? "Werkzeug meldet Fehler" : "ausgeführt") : "ohne Ergebnis"});
  }
  return aufrufe;
}
/* Jede genannte Werkzeugnutzung muss zum mitgeschickten Server und zur Erlaubnisliste passen. */
function mcpAufrufePruefen(aufrufe, tools){
  const liste = Array.isArray(aufrufe) ? aufrufe : [];
  const pruef = (tools && tools.pruef) || {};
  const zaehler = Object.create(null);
  for (const a of liste){
    const e = pruef[String(a.connector || "")];
    if (!e) return {ok:false, grund:"Werkzeug nicht zugewiesen",
      text:"Der Anbieter nennt den Server „" + String(a.connector || "") + "“, der nicht in der Anfrage stand."};
    if (!e.erlaubnis.includes(String(a.werkzeug || "")))
      return {ok:false, grund:"Werkzeug nicht erlaubt",
        text:"Das Werkzeug „" + String(a.werkzeug || "") + "“ steht nicht in der Erlaubnisliste."};
    zaehler[a.connector] = (zaehler[a.connector] || 0) + 1;
    if (e.max && zaehler[a.connector] > e.max)
      return {ok:false, grund:"Lauf gedeckelt",
        text:"Aufrufe je Lauf erreicht (" + e.max + ")."};
  }
  return {ok:true, grund:"", text:""};
}
function mcpAntwortProtokoll(protokoll, payload, aufrufe){
  const liste = Array.isArray(aufrufe) ? aufrufe : mcpAntwortAufrufe(payload);
  for (const a of liste)
    mcpAnhaengen(protokoll, mcpProtokollZeile(a.connector, a.werkzeug, a.ok, a.grund));
  return liste;
}
/* Feste Antwortform: nur der Textblock zählt; mit Schema muss er genau dazu passen. Werkzeugausgaben
   werden nie zur Antwort. */
function mcpFormVerwerten(aus, o){
  o = o || {};
  const text = String((aus && aus.text) || "");
  if (!o.schema) return {ok:true, text, json:null, grund:""};
  if (!text.trim()) return {ok:false, text, json:null, grund:"Form verletzt",
    message:"Die Antwort ist leer; die feste Form verlangt Inhalt."};
  let json;
  try { json = JSON.parse(text); }
  catch (e){ return {ok:false, text, json:null, grund:"Form verletzt",
    message:"Die Antwort entspricht nicht der festen Form (kein gültiges JSON)."}; }
  if (!json || typeof json !== "object" || Array.isArray(json))
    return {ok:false, text, json:null, grund:"Form verletzt",
      message:"Die Antwort entspricht nicht der festen Form (kein Objekt)."};
  for (const k of Array.isArray(o.schema.required) ? o.schema.required : []){
    if (!Object.prototype.hasOwnProperty.call(json, k))
      return {ok:false, text, json:null, grund:"Form verletzt",
        message:"Der Antwort fehlt das Feld „" + String(k) + "“ aus der festen Form."};
  }
  return {ok:true, text, json, grund:""};
}

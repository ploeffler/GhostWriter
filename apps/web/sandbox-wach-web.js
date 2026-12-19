/* Sandbox-Wächter (#1408, Q395): Zustand der Sandbox einer Bibliothek prüfen und eine pausierte Sandbox wecken,
   bevor der Buch-Anker (`buch-anker-web.js`) ein Gespräch baut oder sendet. Kein Anlegen, kein Löschen, kein
   Dauerlauf: geprüft wird nur, wenn ohnehin gesendet wird; das Vorwärmen beim Tabwechsel bleibt `vorwaermen-web.js`. */
function sandboxWachText(state){
  switch (String(state || "").toLowerCase()){
    case "running": return "Sandbox ist bereit.";
    case "starting": return "Sandbox startet noch.";
    case "paused": return "Sandbox ist pausiert und wird geweckt.";
    case "missing": return "Sandbox ist nicht mehr vorhanden.";
    case "none": return "Für dieses Buch gibt es noch keine Sandbox.";
    default: return "Zustand der Sandbox unbekannt.";
  }
}
function sandboxWachWeckenNoetig(state){ return String(state || "").toLowerCase() === "paused"; }
/* Weckt nur, wenn die Sandbox pausiert ist, und meldet den Zustand danach. Fehler bleiben still: der Aufrufer
   entscheidet, ob er trotzdem sendet (OpenHands setzt beim Senden selbst fort). */
async function sandboxWachPruefen(anker){
  const rec = anker || (typeof ohAnchorGet === "function" ? ohAnchorGet(typeof ohSandboxKey === "function" ? ohSandboxKey() : "") : null);
  if (!rec || !rec.sandbox_id) return {state:"none", sandbox_id:"", text:sandboxWachText("none")};
  let st;
  try { st = await ohSandboxState(rec); } catch (e) { return {state:"unbekannt", sandbox_id:rec.sandbox_id, text:sandboxWachText("")}; }
  const state = (st && st.state) || "unbekannt";
  if (!sandboxWachWeckenNoetig(state)) return {state, sandbox_id:(st && st.sandbox_id) || rec.sandbox_id, text:sandboxWachText(state)};
  try { await ohSandboxResume(rec.sandbox_id); return {state:"running", sandbox_id:rec.sandbox_id, text:sandboxWachText("running"), geweckt:true}; }
  catch (e) { return {state, sandbox_id:rec.sandbox_id, text:"Sandbox ließ sich nicht wecken; sie wird beim Senden fortgesetzt.", geweckt:false, fehler:(e && e.message) || ""}; }
}

/* ---------- Gesundheitsblock der Sandbox (#1251, Q417) ----------
   Drei Stufen aus echten API-Antworten: Bereit (grün), Eingeschränkt (gelb), Gestört (rot). Dazu die Rohwerte
   ohne Secrets: Sandbox-Status und status_detail, Anlage und Laufzeit, letzte Beendigung, Anker-Sitzung,
   Repositories mit Status und Klon-Fehler. Geprüft wird nur auf Klick; repariert oder gelöscht wird nie von selbst. */
const SW = {daten:null, msg:"", laeuft:false, at:0};
const SW_STUFEN = {
  bereit:{id:"bereit", label:"Bereit", cls:"ok", rang:0},
  eingeschraenkt:{id:"eingeschraenkt", label:"Eingeschränkt", cls:"warn", rang:1},
  gestoert:{id:"gestoert", label:"Gestört", cls:"err", rang:2}
};
function swStufe(id){ return SW_STUFEN[id] || SW_STUFEN.eingeschraenkt; }

/* Nur bekannte Felder übernehmen. Was nicht in dieser Liste steht, bleibt draußen – auch Schlüssel und Token,
   die in einer Antwort auftauchen könnten (#1251: keine Secrets in Anzeige, Log oder Fixtures). */
function swDaten(sandbox, conv, anchor, hinweis){
  const sb = sandbox && typeof sandbox === "object" ? sandbox : {};
  const c = conv && typeof conv === "object" ? conv : {};
  const a = anchor && typeof anchor === "object" ? anchor : {};
  const txt = v => v == null ? "" : String(v).trim();
  const num = v => Number.isFinite(Number(v)) ? Number(v) : 0;
  const term = sb.last_termination && typeof sb.last_termination === "object" ? sb.last_termination : null;
  const roh = txt(sb.status || c.sandbox_status).toUpperCase();
  return {
    state: hinweis || ohStateName(roh) || "unknown",
    statusDetail: txt(sb.status_detail),
    sandboxId: txt(sb.id || sb.sandbox_id || a.sandbox_id),
    created: num(sb.created_at),
    termination: term ? {reason:txt(term.reason || term.status || term.kind), exit:term.exit_code == null ? null : num(term.exit_code), at:num(term.at || term.created_at)} : null,
    convSandbox: txt(c.sandbox_status),
    convExecution: txt(c.execution_status || c.status),
    anchorAt: num(a.at),
    anchorSandbox: txt(a.sandbox_id),
    repos: (Array.isArray(sb.repositories) ? sb.repositories : []).slice(0, 8).map(r => ({
      name: txt((r && (r.name || r.repository || r.url || r.path)) || ""),
      status: txt(r && r.status),
      error: txt(r && r.error)
    }))
  };
}

/* Eine Beendigung ist auffällig, wenn sie einen Fehler nennt oder mit einem anderen Code als 0 endet. */
function swTermAuffaellig(t){
  if (!t) return false;
  if (["error", "fehler", "oom", "timeout", "killed", "crash", "crashed", "signal"].includes(String(t.reason || "").toLowerCase())) return true;
  return t.exit != null && t.exit !== 0;
}
function swTermText(t){
  if (!t) return "";
  const teile = [];
  if (t.reason) teile.push(t.reason);
  if (t.exit != null) teile.push("Code " + t.exit);
  return teile.join(", ") || "ohne Angabe";
}

/* Urteil: die schwerste Feststellung bestimmt die Stufe; jeder Grund steht darunter. */
function swUrteil(d){
  const gruende = [], add = (stufe, text) => gruende.push({stufe, text});
  if (!d) return Object.assign({}, SW_STUFEN.eingeschraenkt, {gruende:[{stufe:"eingeschraenkt", text:"Noch nicht geprüft."}]});
  const st = String(d.state || "unknown").toLowerCase();
  if (st === "error") add("gestoert", "Die Sandbox meldet einen Fehler.");
  else if (st === "missing") add("gestoert", "Die Sandbox ist nicht mehr vorhanden.");
  else if (st === "none") add("gestoert", "Es gibt keine Sandbox für diese Bibliothek.");
  else if (st === "paused") add("eingeschraenkt", "Die Sandbox schläft; „Fortsetzen“ weckt sie.");
  else if (st === "starting") add("eingeschraenkt", "Die Sandbox startet noch.");
  else if (st !== "running") add("eingeschraenkt", "Der Zustand der Sandbox ist unbekannt.");
  if (d.statusDetail) add("eingeschraenkt", "Grund der Sandbox: " + d.statusDetail);
  if (swTermAuffaellig(d.termination)) add("gestoert", "Letzte Beendigung auffällig: " + swTermText(d.termination));
  (d.repos || []).forEach(r => {
    const name = r.name || "Repository";
    if (r.error) add("eingeschraenkt", name + ": Klon-Fehler – " + r.error);
    else if (r.status && !["cloned", "ready"].includes(String(r.status).toLowerCase())) add("eingeschraenkt", name + ": Status " + r.status);
  });
  const ex = String(d.convExecution || "").toLowerCase();
  if (["error", "failed", "crashed"].includes(ex)) add("gestoert", "Die Anker-Sitzung ist gescheitert (" + d.convExecution + ").");
  if (d.convSandbox && String(d.convSandbox).toLowerCase() !== "running" && st === "running")
    add("eingeschraenkt", "Die Anker-Sitzung sieht die Sandbox als " + String(d.convSandbox).toLowerCase() + ".");
  if (d.anchorAt && d.created && d.anchorAt < d.created) add("eingeschraenkt", "Der Anker ist älter als die Sandbox.");
  const rang = gruende.reduce((m, g) => Math.max(m, swStufe(g.stufe).rang), 0);
  const stufe = rang === 2 ? "gestoert" : rang === 1 ? "eingeschraenkt" : "bereit";
  const s = swStufe(stufe);
  return Object.assign({}, s, {gruende:gruende.length ? gruende : [{stufe:"bereit", text:"Sandbox läuft, Repository geklont, Anker bereit."}]});
}

/* Rohwerte für die Anzeige; fehlende Angaben stehen als „–“ da, nicht als „unbekannt“. */
function swRoh(d){
  if (!d) return [];
  const zeit = v => v ? fmtTime(v) : "–";
  const zeilen = [
    {name:"Sandbox", wert:(d.state || "–") + (d.statusDetail ? " – " + d.statusDetail : "")},
    {name:"Angelegt", wert:zeit(d.created)},
    {name:"Letzte Beendigung", wert:d.termination ? swTermText(d.termination) + (d.termination.at ? " am " + fmtTime(d.termination.at) : "") : "–"},
    {name:"Anker-Sitzung", wert:(d.convSandbox || "–") + (d.convExecution ? " / " + d.convExecution : "")}
  ];
  (d.repos || []).forEach(r => zeilen.push({name:r.name || "Repository", wert:(r.status || "–") + (r.error ? " – " + r.error : "")}));
  return zeilen;
}

/* Der Block im Reiter KI. `opts.quota` steht getrennt daneben, `opts.msg` zeigt den letzten Fehler. */
function swBlockHtml(d, opts){
  const o = opts || {}, u = swUrteil(d);
  const knoepfe = ['<button class="btn" data-act="set-oh-gesundheit-pruefen">Prüfen</button>'];
  if (d && String(d.state).toLowerCase() === "paused") knoepfe.push('<button class="btn" data-act="set-oh-gesundheit-resume">Fortsetzen</button>');
  if (d && ["error", "missing", "none"].includes(String(d.state).toLowerCase())) knoepfe.push('<button class="btn" data-act="set-oh-sandbox-reinit">Neu aufbauen</button>');
  const zeilen = swRoh(d).map(z => `<tr><td class="dim">${esc(z.name)}</td><td>${esc(z.wert)}</td></tr>`).join("");
  const gruende = u.gruende.map(g => `<li>${esc(g.text)}</li>`).join("");
  return `<div class="gw-sw" role="group" aria-label="Gesundheit der Sandbox">
    <p class="gw-sw-kopf"><b>Gesundheit</b> <span class="gw-sw-stufe ${u.cls}" data-stufe="${u.id}">${esc(u.label)}</span>
      <span class="dim">${SW.at ? "geprüft " + esc(fmtTime(SW.at)) : "noch nicht geprüft"}</span></p>
    <ul class="gw-sw-gruende">${gruende}</ul>
    ${zeilen ? `<table class="kv gw-sw-roh">${zeilen}</table>` : ""}
    ${o.quota ? `<p class="dim">Kontingent: ${esc(o.quota)}</p>` : ""}
    ${o.msg ? `<p class="dim" role="status">${esc(o.msg)}</p>` : ""}
    <div class="row" style="gap:6px">${knoepfe.join("")}</div>
    <p class="dim" style="margin:6px 0">Prüfen liest Sandbox, Anker und Repositories frisch. Die App repariert und löscht nichts von selbst; „Neu aufbauen“ fragt vorher und nennt den Verbrauch.</p></div>`;
}

/* ---------- Reiter „Connectoren“ (#1715, B4) ----------
   Zeichnet nur: Katalog, Hauptschalter, Token (maskiert), Erlaubnisliste, Limits, Zuweisungen und den
   kostenlosen Test „Prüfen“. Die Regeln stehen in ai/connectoren-web.js; hier werden sie sichtbar.
   Das Token wird nie in ein Feld geschrieben, nur als Maskierung genannt. Die Anbindung an die
   Einstellungen (Reiter) folgt nach Q473; bis dahin liefert diese Datei nur den Baustein. */
function connectorEsc(v){
  if (typeof esc === "function") return esc(v);
  return String(v == null ? "" : v).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
}
function connectorStatusPunkt(z){
  const farbe = z.tone === "ok" ? "var(--status-ki-ok)" : z.tone === "warn" ? "var(--text-danger-strong)" : "var(--status-ki-idle)";
  return `<span style="color:${farbe}" aria-hidden="true">●</span> <span class="dim">${connectorEsc(z.text)}</span>`;
}
function connectorLinks(k){
  const teile = [];
  if (k.bedingungen) teile.push(`<a href="${connectorEsc(k.bedingungen)}" target="_blank" rel="noopener noreferrer">Nutzungsbedingungen</a>`);
  if (k.datenschutz) teile.push(`<a href="${connectorEsc(k.datenschutz)}" target="_blank" rel="noopener noreferrer">Datenschutz</a>`);
  return teile.join(" · ");
}
function connectorZuweisungFeld(c, verbindungen){
  const liste = Array.isArray(c.zuweisungen) ? c.zuweisungen : [];
  if (!Array.isArray(verbindungen) || !verbindungen.length)
    return `<p class="dim">Keine KI-Verbindungen gefunden. Zuweisungen brauchen eine Verbindung aus der Bibliothek.</p>`;
  const voll = liste.length >= GW_CONNECTOR_MAX_ZW;
  const felder = verbindungen.map(v => {
    const id = String(v.id || ""), an = liste.includes(id);
    const hinweis = connectorZuweisungHinweis(v);
    return `<label style="display:block;font-size:var(--font-13)"><input type="checkbox" data-act="connector-zuweisung" data-id="${connectorEsc(c.id)}" data-verbindung="${connectorEsc(id)}"${an ? " checked" : ""}${!an && voll ? " disabled" : ""}> ${connectorEsc(v.name || id)}${hinweis ? `<div class="dim">${connectorEsc(hinweis)}</div>` : ""}</label>`;
  }).join("");
  return `${felder}<p class="dim" style="margin:4px 0 0">Höchstens drei Zuweisungen; Standard ist keine.</p>`;
}
function connectorKarte(k, c, verbindungen, jetzt){
  const z = c ? connectorZustand(c, jetzt) : {state:"neu", tone:"idle", text:"noch nicht angelegt", why:""};
  const verfuegbar = k.verfuegbar !== false;
  const kopf = `<div class="row" style="justify-content:space-between;gap:8px"><b>${connectorEsc(k.name)}</b>${connectorStatusPunkt(z)}</div>
    <p style="margin:6px 0">${connectorEsc(k.zweck)}</p>
    <p class="dim" style="margin:4px 0">Gesendete Daten: ${connectorEsc(k.daten)}</p>
    <p class="dim" style="margin:4px 0">${connectorLinks(k)}</p>`;
  if (!verfuegbar){
    return `<section class="card dim" data-connector="${connectorEsc(k.id)}">${kopf}
      <div class="note info" role="status">${connectorEsc(k.grund || "Dieser Dienst ist in dieser Fassung nicht nutzbar.")}</div>
      <button class="btn" type="button" disabled>Aus Katalog anlegen</button></section>`;
  }
  if (!c){
    return `<section class="card" data-connector="${connectorEsc(k.id)}">${kopf}
      <p class="dim" style="margin:6px 0">Standard ist aus. Erst nach Token, Erlaubnisliste und Tageslimit läuft ein Aufruf.</p>
      <button class="btn" type="button" data-act="connector-neu" data-katalog="${connectorEsc(k.id)}">Aus Katalog anlegen</button></section>`;
  }
  const warnung = connectorErlaubnisWarnung(c);
  const nutzung = connectorNutzung(c, jetzt);
  const pruef = connectorPruefStand(c.id);
  const tools = pruef && Array.isArray(pruef.tools) ? pruef.tools : [];
  return `<section class="card" data-connector="${connectorEsc(k.id)}">${kopf}
    <label style="display:block;font-size:var(--font-13)"><input type="checkbox" data-act="connector-an" data-id="${connectorEsc(c.id)}"${c.an ? " checked" : ""}> eingeschaltet</label>
    <table class="kv" style="margin-top:8px">
      <tr><td>Token<div class="dim">nur in diesem Browser</div></td><td>
        <div class="dim">${connectorEsc(connectorTokenMaske(c) || "kein Token gespeichert")}</div>
        <input type="password" autocomplete="new-password" placeholder="neues Token" data-connector-token="${connectorEsc(c.id)}" style="width:100%;margin-top:4px">
        <div class="row" style="gap:6px;margin-top:4px"><button class="btn" type="button" data-act="connector-token-save" data-id="${connectorEsc(c.id)}">Speichern</button><button class="btn" type="button" data-act="connector-token-del" data-id="${connectorEsc(c.id)}">Löschen</button></div></td></tr>
      <tr><td>Erlaubnisliste<div class="dim">nur diese Werkzeuge</div></td><td>
        <textarea data-connector-erlaubnis="${connectorEsc(c.id)}" rows="2" style="width:100%" placeholder="Werkzeugnamen, durch Komma getrennt">${connectorEsc((c.erlaubnis || []).join(", "))}</textarea>
        <div class="row" style="gap:6px;margin-top:4px"><button class="btn" type="button" data-act="connector-erlaubnis-save" data-id="${connectorEsc(c.id)}">Speichern</button></div>
        ${warnung.text ? `<div class="note ${warnung.leer ? "err" : "info"}" role="status" style="margin-top:4px">${connectorEsc(warnung.text)}</div>` : ""}</td></tr>
      <tr><td>Tageslimit</td><td><div class="row" style="gap:4px">
        <input type="number" min="1" step="1" value="${c.limit_aufrufe != null ? connectorEsc(String(c.limit_aufrufe)) : ""}" placeholder="Aufrufe" data-connector-limit-aufrufe="${connectorEsc(c.id)}" style="width:90px">
        <input type="number" min="0" step="0.01" value="${c.limit_eur != null ? connectorEsc(String(c.limit_eur)) : ""}" placeholder="€" data-connector-limit-eur="${connectorEsc(c.id)}" style="width:90px">
        <button class="btn" type="button" data-act="connector-limit-save" data-id="${connectorEsc(c.id)}">Speichern</button></div>
        <div class="dim">${connectorEsc(nutzung.text)}</div></td></tr>
      <tr><td>Aufrufe je Lauf</td><td><div class="row" style="gap:4px"><input type="number" min="0" step="1" value="${c.aufrufe_lauf ? connectorEsc(String(c.aufrufe_lauf)) : ""}" placeholder="0 = kein Deckel" data-connector-aufrufe-lauf="${connectorEsc(c.id)}" style="width:120px"><button class="btn" type="button" data-act="connector-lauf-save" data-id="${connectorEsc(c.id)}">Speichern</button></div><div class="dim">0 = kein Deckel</div></td></tr>
    </table>
    <div style="margin-top:10px"><b style="font-size:var(--font-13)">Zuweisung zu KI-Verbindungen</b>${connectorZuweisungFeld(c, verbindungen)}</div>
    <div class="row" style="gap:6px;margin-top:10px">
      <button class="btn" type="button" data-act="connector-pruefen" data-id="${connectorEsc(c.id)}"${k.auth === "token" && !connectorTokenDa(c) ? " disabled" : ""}>Prüfen (listet Werkzeuge, kostenlos)</button>
      <button class="btn" type="button" data-act="connector-entfernen" data-id="${connectorEsc(c.id)}">Entfernen</button>
    </div>
    <div class="dim" role="status" data-connector-pruef="${connectorEsc(c.id)}" style="margin-top:6px">${connectorEsc(connectorPruefText(c))}</div>
    ${tools.length ? `<div class="dim">Werkzeuge: ${tools.map(t => connectorEsc(t)).join(", ")}</div>` : ""}
  </section>`;
}
/* Der ganze Bereich „Connectoren“; `o.verbindungen` sind die KI-Verbindungen der Bibliothek. */
function connectorenAnsichtHtml(o){
  o = o || {};
  const liste = Array.isArray(o.connectoren) ? o.connectoren : connectorenLaden();
  const verbindungen = Array.isArray(o.verbindungen) ? o.verbindungen : [];
  const jetzt = o.jetzt;
  const gesamt = connectorenGesamtLaden(), gz = connectorenGesamtZustand(jetzt);
  const karten = GW_CONNECTOR_KATALOG.map(k => {
    const c = liste.find(x => x && x.katalog === k.id) || null;
    return connectorKarte(k, c, verbindungen, jetzt);
  }).join("");
  const dienste = GW_CONNECTOR_KATALOG.map(k => `<tr><td>${connectorEsc(k.name)}${k.verfuegbar === false ? ' <span class="dim">(ausgegraut)</span>' : ""}</td><td>${connectorEsc(k.zweck)}</td><td>${connectorLinks(k)}</td></tr>`).join("");
  return `<section class="card" id="gw-connectoren">
    <b>Connectoren</b>
    <p class="dim" style="margin:6px 0">Connectoren sind Werkzeugdienste über MCP, keine KI-Verbindungen. Nichts läuft ohne ausdrückliche Einrichtung: Standard aus, Token nur in diesem Browser, feste Erlaubnisliste und ein Tageslimit. Werkzeugausgaben sind Hinweise, keine Belege.</p>
    <table class="kv"><tr><td>Gesamtlimit<div class="dim">über alle Connectoren</div></td><td><div class="row" style="gap:4px">
      <input type="number" min="1" step="1" value="${gesamt.limit_aufrufe != null ? connectorEsc(String(gesamt.limit_aufrufe)) : ""}" placeholder="Aufrufe" data-connector-gesamt-aufrufe style="width:90px">
      <input type="number" min="0" step="0.01" value="${gesamt.limit_eur != null ? connectorEsc(String(gesamt.limit_eur)) : ""}" placeholder="€" data-connector-gesamt-eur style="width:90px">
      <button class="btn" type="button" data-act="connector-gesamt-save">Speichern</button></div>
      <div class="dim">${connectorEsc(gz.text)}</div></td></tr></table>
    ${karten}
  </section>
  <section class="card"><b>Externe Dienste</b><p class="dim" style="margin:6px 0">Nur diese Dienste stehen im Katalog. Freie Adressen gibt es nicht; OAuth-Dienste bleiben ausgegraut, bis die Anmeldung umgesetzt ist.</p>
    <table class="kv"><tr><td class="dim">Dienst</td><td class="dim">Zweck</td><td class="dim">Pflichttexte</td></tr>${dienste}</table></section>`;
}
const connectorenAnsichtKarte = connectorenAnsichtHtml;

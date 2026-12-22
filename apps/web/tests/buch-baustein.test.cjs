// Baustein „Gesprächssicherung und Buch-Gespräch“ auf jeder Buchseite (#1580, Q394).
// Zugeklappt eine Zeile, aufgeklappt Sicherungen (#1575) und der Weg zum vorhandenen Claude-Chat.
// Aufruf: node apps/web/tests/buch-baustein.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const web = f => fs.readFileSync(path.join(__dirname, "..", f), "utf8");
const src = web("buch-baustein-web.js"), css = web("buch-baustein.css");

function make(o){
  o = o || {};
  const inserted = [], removed = [], events = [], focused = [], scrolled = [];
  const node = () => {
    const n = {innerHTML:"", textContent:"", className:"", open:false, parentNode:null, children:[],
      querySelector: sel => (n.map && n.map[sel]) || null,
      appendChild(c){ n.children.push(c); c.parentNode = n; if (c.id) n.map["#" + c.id] = c; }, remove(){ n.gone = true; removed.push(n); },
      addEventListener(ev, fn){ events.push({node:n, ev, fn}); }, querySelectorAll: () => n.list || [], map:{}};
    return n;
  };
  const root = node();
  root.insertBefore = (el, before) => { inserted.push({el, before}); root.firstChild = el; };
  root.firstChild = {dummy:true};
  const doc = {createElement: () => { const n = node();
      n.map['[data-bb="sicherungen"]'] = node(); n.map['[data-bb="kopf"]'] = node(); n.map['[data-act="bbchat"]'] = node();
      if (o.vorhanden) n.map['[data-bb="sicherungen"]'].map["#gw-chatbak"] = o.vorhanden;
      return n; }, querySelector: sel => (o.aside && sel === "aside.claude" ? o.aside : null),
    getElementById: id => (o.feld && id === "askIn" ? o.feld : null)};
  const calls = [], panels = [];
  const ctx = {S:o.S || {chat:[]}, esc:s => String(s), GW_PORTS:{afterRender:(name, r) => { calls.push(name); }, noChat:!!o.noChat}, document:doc,
    chatBackupHint:async () => { calls.push("hint"); return o.hint || ""; }, claudePanel:() => { panels.push(1); return "<aside>Panel</aside>"; }, console, Promise, JSON, String, Number, Array, Object, RegExp};
  vm.createContext(ctx);
  vm.runInContext(src + "\nthis.api = {BB_SEITEN, BB_KONTEXT, bbTitel, bbKopf, bbKontext, bbChatHtml, bbHtml, bbZahl, bbFill, bbInsert, bbChatOeffnen, BB_LEER, BB_WEB_HINWEIS};", ctx);
  return {ctx, api:ctx.api, root, node, inserted, removed, events, calls, panels, focused, scrolled, doc};
}
const flush = async () => { for (let i = 0; i < 6; i++) await new Promise(d => setTimeout(d, 0)); };

(async () => {
  const m = make();
  // Buchseiten sind abgedeckt: Buch, Kapitel, Abschnitt, Figur, Hinweisdurchsicht
  for (const s of ["projektuebersicht", "kapitelansicht", "abschnitt-bearbeiten", "figur-bearbeiten", "figuren", "hinweisdurchsicht"])
    assert.ok(m.api.BB_SEITEN.includes(s), "Seite fehlt: " + s);
  assert.ok(!m.api.BB_SEITEN.includes("buecherregal"), "Bibliothek bekommt keinen Buch-Baustein");

  // Kopfzeile: Zahl der Sicherungen und Gesprächsstand
  assert.equal(m.api.bbKopf(0, 0), "keine offene Sicherung · Gespräch noch nicht begonnen");
  assert.equal(m.api.bbKopf(1, 1), "1 offene Sicherung · 1 Nachricht im Gespräch");
  assert.equal(m.api.bbKopf(3, 7), "3 offene Sicherungen · 7 Nachrichten im Gespräch");
  assert.equal(m.api.bbKontext("abschnitt-bearbeiten"), "Das Gespräch arbeitet mit diesem Abschnitt.");
  assert.equal(m.api.bbKontext("figur-bearbeiten"), "Das Gespräch arbeitet mit dieser Figur.");
  assert.equal(m.api.bbKontext("unbekannt"), "Das Gespräch arbeitet mit diesem Buch.");

  // Einbau: nur auf Buchseiten, genau ein Baustein, zugeklappt
  assert.equal(m.api.bbInsert("buecherregal", m.root), null);
  assert.equal(m.inserted.length, 0, "Bibliothek: nichts eingefügt");
  const box = m.api.bbInsert("abschnitt-bearbeiten", m.root);
  assert.ok(box, "Baustein eingefügt");
  assert.equal(m.inserted.length, 1);
  assert.equal(box.className, "gw-bb");
  assert.equal(box.open, false, "zugeklappt");
  assert.match(box.innerHTML, /Gesprächssicherung und Buch-Gespräch/);
  assert.match(box.innerHTML, /Das Gespräch arbeitet mit diesem Abschnitt\./);
  assert.match(box.innerHTML, /data-act="bbchat"/);
  assert.doesNotMatch(box.innerHTML, /<aside>Panel<\/aside>/, "Desktop: kein zweiter Chat");
  await flush();
  assert.ok(m.calls.includes("hint"), "Sicherungen werden über chatBackupHint() geholt");

  // Erneutes Rendern ersetzt den alten Baustein, statt einen zweiten zu setzen
  const alt = m.node(); m.root.querySelector = sel => (sel === ".gw-bb" ? alt : null);
  m.api.bbInsert("projektuebersicht", m.root);
  assert.equal(alt.gone, true, "alter Baustein entfernt");
  assert.equal(m.inserted.length, 2);

  // Titel, Kopfzeile und Inhalt hängen am Chat: mit Seitenleiste wie bisher, ohne Chat nur Sicherungen (#1753)
  assert.equal(m.api.bbTitel(true), "Gesprächssicherung und Buch-Gespräch");
  assert.equal(m.api.bbTitel(false), "Gesprächssicherungen");
  assert.equal(m.api.bbKopf(0, 0, false), "keine offene Sicherung", "Web-App: kein Gesprächsstand");
  assert.equal(m.api.bbKopf(2, 0, false), "2 offene Sicherungen");
  assert.equal(m.api.bbKopf(2, 3, true), "2 offene Sicherungen · 3 Nachrichten im Gespräch");
  const htmlChat = m.api.bbHtml("abschnitt-bearbeiten", {chat:true});
  assert.match(htmlChat, /data-act="bbchat"/); assert.match(htmlChat, /Buch-Gespräch/);
  const htmlWeb = m.api.bbHtml("abschnitt-bearbeiten", {chat:false});
  assert.doesNotMatch(htmlWeb, /data-act="bbchat"/, "Web-App: kein Knopf „Gespräch öffnen“");
  assert.doesNotMatch(htmlWeb, /Buch-Gespräch/, "Web-App: kein Abschnitt Buch-Gespräch");
  assert.match(htmlWeb, /Gesprächssicherungen/); assert.match(htmlWeb, /data-bb="ohnechat"/);
  assert.match(htmlWeb, /nur im Chat der Claude-App/);
  assert.equal(m.panels.length, 0, "kein claudePanel im Baustein");

  // Web-App ohne Chat (#1753, Q474): ohne offene Sicherung erscheint der Baustein gar nicht
  const leer = make({noChat:true});
  const b2 = leer.api.bbInsert("kapitelansicht", leer.root);
  assert.ok(b2, "Baustein wird zunächst versteckt eingefügt");
  assert.equal(b2.hidden, true, "bis die Sicherungen bekannt sind, unsichtbar");
  await flush();
  assert.equal(b2.gone, true, "ohne offene Sicherung entfernt");
  assert.ok(leer.removed.includes(b2));
  assert.doesNotMatch(b2.innerHTML, /data-act="bbchat"/);
  assert.doesNotMatch(b2.innerHTML, /Buch-Gespräch/);
  assert.equal(leer.panels.length, 0, "kein Chatfeld, das nicht sendet");

  // Web-App mit offener Sicherung: Zeile bleibt, aber nur Sicherungen und ein ehrlicher Verweis
  const offen = make({noChat:true, vorhanden:{querySelectorAll: () => [{}, {}]}});
  const b3 = offen.api.bbInsert("figur-bearbeiten", offen.root);
  await flush();
  assert.equal(b3.gone, undefined, "mit offener Sicherung bleibt der Baustein");
  assert.equal(b3.hidden, false);
  assert.match(b3.innerHTML, /Gesprächssicherungen/);
  assert.match(b3.innerHTML, /data-bb="ohnechat"/);
  assert.match(b3.innerHTML, /nur im Chat der Claude-App/);
  assert.doesNotMatch(b3.innerHTML, /Buch-Gespräch/);
  assert.doesNotMatch(b3.innerHTML, /data-act="bbchat"/);
  assert.equal(b3.map['[data-bb="kopf"]'].textContent, "2 offene Sicherungen", "ohne Gesprächsstand");
  assert.equal(offen.panels.length, 0);

  // Zähler: offene Sicherungen aus der Hinweisbox (#gw-chatbak)
  const m3 = make();
  const sicher = m3.node(); sicher.list = [{}, {}, {}];
  const host = m3.node(); host.map["#gw-chatbak"] = sicher;
  assert.equal(m3.api.bbZahl(host), 3);
  assert.equal(m3.api.bbZahl(null), 0);

  // Füllen: vorhandene Hinweisbox wandert in den Baustein, Kopfzeile wird gesetzt
  const m4 = make({S:{chat:[{role:"user"}, {role:"assistant"}]}});
  const sec = m4.node(), kopf = m4.node(), chatSec = m4.node();
  const b4 = {querySelector: sel => sel === '[data-bb="sicherungen"]' ? sec : sel === '[data-bb="kopf"]' ? kopf : null};
  const hint = m4.node(); hint.list = [{}]; hint.id = "gw-chatbak";
  sec.map["#gw-chatbak"] = null;
  const root4 = m4.node(); root4.map["#gw-chatbak"] = hint;
  await m4.api.bbFill(b4, root4, "projektuebersicht");
  assert.deepEqual(sec.children, [hint], "Hinweisbox wird verschoben, nicht kopiert");
  assert.equal(kopf.textContent, "1 offene Sicherung · 2 Nachrichten im Gespräch");

  // Ohne Hinweisbox: chatBackupHint() liefert den Inhalt; ohne Ergebnis bleibt der erklärende Satz
  const m5 = make({hint:"<div class=\"note warn\" id=\"gw-chatbak\"><ul><li data-pr=\"7\"></li></ul></div>"});
  const sec5 = m5.node(), kopf5 = m5.node();
  const b5 = {querySelector: sel => sel === '[data-bb="sicherungen"]' ? sec5 : sel === '[data-bb="kopf"]' ? kopf5 : null};
  sec5.map["#gw-chatbak"] = null;
  const root5 = m5.node();
  await m5.api.bbFill(b5, root5, "abschnitt-bearbeiten");
  assert.match(sec5.innerHTML, /data-pr="7"/);
  const m6 = make({hint:""});
  const sec6 = m6.node(), kopf6 = m6.node();
  const b6 = {querySelector: sel => sel === '[data-bb="sicherungen"]' ? sec6 : sel === '[data-bb="kopf"]' ? kopf6 : null};
  sec6.map["#gw-chatbak"] = null;
  await m6.api.bbFill(b6, m6.node(), "figuren");
  assert.match(sec6.innerHTML, /Keine Gesprächssicherung offen/);
  assert.equal(kopf6.textContent, "keine offene Sicherung · Gespräch noch nicht begonnen");

  // „Gespräch öffnen“: zum vorhandenen Chat scrollen und das Eingabefeld fokussieren
  let fokus = 0, gescrollt = 0;
  const m7 = make({aside:{scrollIntoView:() => { gescrollt++; }}, feld:{focus:() => { fokus++; }}});
  m7.api.bbChatOeffnen();
  assert.equal(gescrollt, 1); assert.equal(fokus, 1);

  // Anschluss an afterRender: der vorige Haken läuft weiter, der Baustein kommt dazu
  const m8 = make();
  m8.ctx.GW_PORTS.afterRender("abschnitt-bearbeiten", m8.root);
  assert.equal(m8.calls[0], "abschnitt-bearbeiten", "voriger Haken zuerst");
  assert.equal(m8.inserted.length, 1, "Baustein nach dem Rendern eingefügt");

  // Schmale Ansicht: Vollbild-Ebene unter 700 px, Sticky-Kopf
  assert.match(css, /@media \(max-width:700px\)/);
  assert.match(css, /\.gw-bb\[open\]\{position:fixed;inset:0/);
  console.log("buch-baustein.test.cjs: ok");
})().catch(e => { console.error(e); process.exit(1); });

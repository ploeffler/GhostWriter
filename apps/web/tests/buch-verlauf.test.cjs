// #1457: Verlauf-Reiter zeigt Prüfungen und abgeschlossene Änderungspakete statt Wortständen.
// Aufruf: node apps/web/tests/buch-verlauf.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const WEB = path.join(__dirname, "..");
const read = f => fs.readFileSync(path.join(WEB, f), "utf8");
const tick = () => new Promise(done => setTimeout(done, 0));

class El {
  constructor(tag){ this.tagName = tag; this.children = []; this.dataset = {}; this.className = ""; this.innerHTML = ""; this.parentElement = null; this.isConnected = true; }
  appendChild(el){ this.children.push(el); el.parentElement = this; return el; }
  addEventListener(){}
  matches(sel){
    if (sel.startsWith("[data-")){
      const key = /^\[data-([\w-]+)\]$/.exec(sel)[1].replace(/-([a-z])/g, (_, c) => c.toUpperCase());
      return this.dataset[key] !== undefined;
    }
    if (sel.startsWith(".")) return this.className.split(/\s+/).includes(sel.slice(1));
    return this.tagName === sel;
  }
  querySelectorAll(sel){ return descendants(this).filter(el => el.matches && el.matches(sel)); }
  querySelector(sel){ return this.querySelectorAll(sel)[0] || null; }
}
const descendants = root => root.children.flatMap(c => [c, ...descendants(c)]);
const box = pane => pane.querySelector("[data-vh]").innerHTML;

const struct = [{id:"c1", title:"Eins", sections:[{id:"s1", title:"A"}]}];
const checks = [
  {kind:"language", result:"passed", date:"2026-12-10", scope:["s1"], report:"reports/language.md"},
  {kind:"structure", result:"failed", date:"2026-12-12", scope:["book"]},
  {kind:"proofreading", result:"passed_with_notes", date:"2026-12-11", time:"17:10", scope:["c1"]}
];
const prs = [
  {number:5, title:"Älteres Paket", state:"closed", closed_at:"2026-12-09T10:00:00Z", html_url:"https://github.com/o/r/pull/5", base:{ref:"buch/a"}},
  {number:8, title:"Neues Paket", state:"closed", merged_at:"2026-12-13T10:00:00Z", html_url:"https://github.com/o/r/pull/8", base:{ref:"buch/a"}},
  {number:9, title:"Noch offen", state:"open", html_url:"https://github.com/o/r/pull/9", base:{ref:"buch/a"}},
  {number:10, title:"Ohne Link", state:"closed", merged_at:"2026-12-14T10:00:00Z", base:{ref:"buch/a"}}
];

function make(opts = {}){
  const calls = [];
  const S = {login:opts.login || "p", owner:"o", repo:"r", book:{branch:opts.branch || "buch/a"}, struct:opts.struct || struct, checks:opts.checks || checks};
  const prsOf = opts.prs === undefined ? (() => prs) : opts.prs;
  const ctx = {
    S, document:{createElement:tag => new El(tag)},
    GW_PORTS:{git:{listPRs:async q => { calls.push(q); return typeof prsOf === "function" ? prsOf(q) : prsOf; }}},
    esc:s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c])),
    label:k => ({structure:["Struktur","S"], language:["Sprache","L"], proofreading:["Korrektur","K"]}[k] || [k, k]), RES:{passed:"bestanden", passed_with_notes:"bestanden mit Hinweisen", failed:"nicht bestanden"},
    rankOf:(e, i) => `${e.date || ""}|${String(e.time || "").padEnd(5, " ")}|${String(i).padStart(12, "0")}`,
    deDate:d => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(d)); return m ? `${m[3]}.${m[2]}.${m[1]}` : String(d); },
    Promise, Map, Set, JSON, Array, Object, String, Number, setTimeout
  };
  vm.createContext(ctx);
  vm.runInContext(read("buch-verlauf-web.js") + "\nthis.api = {bookVerlaufInit, bookVerlaufOpen, verlaufKey, verlaufPRs, verlaufScope, verlaufCheckRows};", ctx);
  return {ctx, S, calls};
}

(async () => {
  // 1) Öffnen, Sortierung, Bereich, Links nur mit Ziel, ein Abruf, Konto im Schlüssel
  {
    const {ctx, S, calls} = make();
    const pane = new El("div");
    ctx.api.bookVerlaufInit(pane);
    assert.equal(calls.length, 0, "Init lädt noch nicht");
    assert.match(box(pane), /Verlauf wird beim Öffnen geladen/, "Init zeigt nur den Platzhalter");

    ctx.api.bookVerlaufOpen(pane);
    await tick();
    assert.equal(calls.length, 1, "Öffnen löst genau einen Abruf aus");
    assert.deepEqual(JSON.parse(JSON.stringify(calls[0])), {state:"closed", base:"buch/a", owner:"o", repo:"r", perPage:100}, "Ports-Aufruf mit geschlossenem Zustand und Buchbranch");

    const html = box(pane);
    assert.ok(html.indexOf("Struktur") < html.indexOf("Korrektur") && html.indexOf("Korrektur") < html.indexOf("Sprache"), "Prüfungen neueste zuerst");
    assert.match(html, /nicht bestanden/); assert.match(html, /bestanden mit Hinweisen/); assert.match(html, /bestanden/);
    assert.match(html, /12\.12\.2026/); assert.match(html, /17:10/); assert.match(html, /Buch/); assert.match(html, /Kapitel 1/); assert.match(html, /1\.1 A/);
    assert.equal((html.match(/data-report=/g) || []).length, 1, "nur die Prüfung mit Bericht ist ein Link");
    assert.match(html, /data-report="reports\/language\.md"/);

    assert.ok(html.indexOf("#10") < html.indexOf("#8") && html.indexOf("#8") < html.indexOf("#5"), "Pakete neueste zuerst");
    assert.doesNotMatch(html, /#9|Noch offen/, "offene Pakete gehören nicht in den Verlauf");
    assert.equal((html.match(/<a class="gw-vh-row"/g) || []).length, 2, "nur Pakete mit GitHub-Ziel sind Links");
    assert.match(html, /href="https:\/\/github\.com\/o\/r\/pull\/8"/);
    assert.match(html, /zusammengeführt/); assert.match(html, /geschlossen ohne Übernahme/);
    assert.match(html, /#10<\/b><span class="gw-vh-title">Ohne Link<\/span>/, "Paket ohne Ziel bleibt Text");

    ctx.api.bookVerlaufOpen(pane); await tick();
    assert.equal(calls.length, 1, "zweiter Tab-Aufruf nutzt den Sitzungscache");
    S.login = "q"; ctx.api.bookVerlaufOpen(pane); await tick();
    assert.equal(calls.length, 2, "anderes Konto lädt erneut");
  }

  // 2) Zwei Aufrufe während eines laufenden Abrufs teilen sich ein Promise
  {
    let resolve; const pending = new Promise(r => { resolve = r; });
    const {ctx, calls} = make({prs:() => pending});
    const pane = new El("div");
    ctx.api.bookVerlaufOpen(pane); ctx.api.bookVerlaufOpen(pane);
    assert.equal(calls.length, 1, "kein zweiter Abruf während des Ladens");
    resolve([{number:3, title:"Paket", state:"closed", merged_at:"2026-12-12T10:00:00Z", html_url:"https://github.com/o/r/pull/3", base:{ref:"buch/a"}}]);
    await tick();
    assert.match(box(pane), /#3/); assert.match(box(pane), /Paket/);
  }

  // 3) Offline und ohne Anmeldung: ruhiger Hinweis, Prüfungen bleiben sichtbar
  {
    const offline = make({checks:[checks[0]], prs:() => { throw {code:"offline"}; }});
    const pane = new El("div"); offline.ctx.api.bookVerlaufOpen(pane); await tick();
    assert.match(box(pane), /Ohne Verbindung zu GitHub werden abgeschlossene Pakete nicht geladen/);
    assert.match(box(pane), /Sprache/, "Prüfungen bleiben auch offline lesbar");

    const login = make({checks:[], prs:() => { throw {code:"no_token"}; }});
    const pane2 = new El("div"); login.ctx.api.bookVerlaufOpen(pane2); await tick();
    assert.match(box(pane2), /Für abgeschlossene Pakete bitte bei GitHub anmelden/);
    assert.doesNotMatch(box(pane2), /Noch keine Prüfungen und keine abgeschlossenen Pakete/, "Fehler ist keine echte Leere");
  }

  // 4) Echte Leere: beide Gruppen ohne Einträge und ohne Fehler
  {
    const {ctx} = make({checks:[], prs:[]});
    const pane = new El("div"); ctx.api.bookVerlaufOpen(pane); await tick();
    assert.equal(box(pane), `<p class="dim">Noch keine Prüfungen und keine abgeschlossenen Pakete.</p>`);
  }

  // 5) Wechsel während des Abrufs: spätes Ergebnis des alten Buchs wird verworfen
  {
    const pending = {}, calls = [];
    const {ctx, S} = make({checks:[], prs:q => { calls.push(q); return new Promise(r => { pending[q.base] = r; }); }});
    const paneA = new El("div"); ctx.api.bookVerlaufOpen(paneA);
    S.book.branch = "buch/b";
    const paneB = new El("div"); ctx.api.bookVerlaufOpen(paneB);
    assert.equal(calls.length, 2, "neues Buch startet einen eigenen Abruf");
    pending["buch/a"]([{number:1, title:"A-Paket", state:"closed", merged_at:"2026-12-12T10:00:00Z", html_url:"https://github.com/o/r/pull/1", base:{ref:"buch/a"}}]);
    await tick();
    assert.doesNotMatch(box(paneB), /A-Paket/, "spätes Ergebnis des alten Buchs erreicht den neuen Reiter nicht");
    assert.doesNotMatch(box(paneA), /A-Paket/, "auch der alte Reiter übernimmt das Ergebnis nicht mehr");
    pending["buch/b"]([{number:2, title:"B-Paket", state:"closed", merged_at:"2026-12-13T10:00:00Z", html_url:"https://github.com/o/r/pull/2", base:{ref:"buch/b"}}]);
    await tick();
    assert.match(box(paneB), /B-Paket/); assert.doesNotMatch(box(paneB), /A-Paket/);
  }

  // 6) Anschluss und Grenzen im Quelltext
  {
    const src = read("abschnitt-breit-web.js");
    assert.doesNotMatch(src, /bookHistory|PROGRESS\.history/, "keine Wortstände mehr im Verlauf");
    assert.match(src, /add\("history", "Verlauf", "history", null\)/);
    assert.match(src, /bookVerlaufInit\(panes\.get\("history"\)\)/);
    assert.ok(src.indexOf('bookVerlaufInit(panes.get("history"))') < src.indexOf("bookTab(frame, BOOK_WIDE.tab)"), "Init vor der ersten Aktivierung, damit ein aktiver Reiter erst dann lädt");
    assert.match(src, /id === "history"[\s\S]{0,160}bookVerlaufOpen/, "Reiteraktivierung öffnet den Verlauf");
    assert.match(src, /CHECKS_RECENT_TEXT[\s\S]{0,80}remove\(\)/, "breiter Umbau blendet den Hinweis aus");
    assert.ok(src.indexOf('min-width:1400px') < src.indexOf("CHECKS_RECENT_TEXT"), "Ausblenden erst nach der Breitenprüfung");
    assert.match(read("../shared/s05-daten-vorlagen.js"), /CHECKS_RECENT_TEXT/, "gestapelte Ansicht und Chat behalten den Hinweis");
    assert.match(read("ports-web.js"), /state[^\n]{0,40}open/, "listPRs behält open als Standard");
    assert.match(read("ports-web.js"), /q\.state === "closed"/, "listPRs kann geschlossene Pakete abfragen");
    assert.doesNotMatch(read("buch-verlauf-web.js"), /Wörter|PROGRESS\.history/);
    console.log("buch-verlauf.test.cjs: ok");
  }
})().catch(e => { console.error(e); process.exitCode = 1; });

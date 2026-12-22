// Buchchronologie (#1204): Jahre vor Christus in Rechnung, Sortierung und Achse.
// Aufruf: node apps/web/tests/buch-chronologie.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const read = f => fs.readFileSync(path.join(__dirname, "..", "..", f), "utf8");
const ctx = {console};
vm.createContext(ctx);
vm.runInContext(read("web/buch-chronologie-web.js") + "\nthis.C = GW_CHRONO;", ctx);
const C = ctx.C;

// Zählung: „-0058“ ist 58 v. Chr. (astronomisch -57), kein Jahr 0, kein ISO-Vorzeichen
assert.deepEqual(JSON.parse(JSON.stringify(C.parse("-0058"))), {year: -57, month: null, day: null});
assert.deepEqual(JSON.parse(JSON.stringify(C.parse("0058"))), {year: 58, month: null, day: null});
assert.equal(C.parse("0000"), null, "kein Jahr 0");
assert.equal(C.parse("-0000"), null);
assert.equal(C.parse("-0058-13"), null);
assert.equal(C.parse("-0058-02-30"), null, "30. Februar gibt es nicht");
assert.equal(C.parse("-0058-02-29"), null, "58 v. Chr. ist kein Schaltjahr");
assert.ok(C.parse("-0057-02-29"), "57 v. Chr. (astronomisch -56) ist ein Schaltjahr");
assert.equal(C.parse("-0056-02-29"), null, "56 v. Chr. (astronomisch -55) nicht");
assert.equal(C.parse("1944-1"), null);
assert.equal(C.parse("58 v. Chr."), null, "nur die Zählung der Datei, kein Freitext");

// Zeiträume und Tagesnummern: gleiche Zahlen wie scripts/chronology.py
assert.deepEqual(JSON.parse(JSON.stringify(C.interval("-0058"))), [C.ordinal(-57, 1, 1), C.ordinal(-57, 12, 31)]);
assert.deepEqual(JSON.parse(JSON.stringify(C.interval("-0058-05"))), [C.ordinal(-57, 5, 1), C.ordinal(-57, 5, 31)]);
assert.equal(C.ordinal(1, 1, 1), 1);
assert.equal(C.ordinal(1944, 5, 12), 709798, "n. Chr. wie date.toordinal()");
assert.equal(C.ordinal(1, 1, 1) - C.ordinal(0, 12, 31), 1, "die Zeitenwende hat keine Lücke");
assert.equal(C.iso(C.ordinal(-57, 5, 12)), "-0058-05-12");
assert.equal(C.iso(C.ordinal(1944, 5, 12)), "1944-05-12");
for (const [y, m, d] of [[-57, 5, 12], [0, 12, 31], [1, 1, 1], [2024, 2, 29], [9999, 12, 31]])
  assert.deepEqual(JSON.parse(JSON.stringify(C.civil(C.ordinal(y, m, d)))), [y, m, d], `Hin und zurück ${y}-${m}-${d}`);

// Anzeige
assert.equal(C.yearLabel(-57), "58 v. Chr.");
assert.equal(C.yearLabel(-57, "en"), "58 BC");
assert.equal(C.yearLabel(1944), "1944");
assert.equal(C.label("-0058-05-12"), "12. Mai 58 v. Chr.");
assert.equal(C.label("-0058-05-12", "en"), "12 May 58 BC");
assert.equal(C.label("-0058-05"), "Mai 58 v. Chr.");
assert.equal(C.label("-0058"), "58 v. Chr.");
assert.equal(C.label("1944-05-12"), "1944-05-12", "n. Chr. wie gespeichert");

// Sortierung: v. Chr. vor n. Chr., innerhalb der Jahre aufsteigend, ohne Datum ans Ende
const entries = [
  {id: "chr-001", kind: "event", date: "-0058"},
  {id: "chr-002", kind: "span", from: "-0058", to: "-0050"},
  {id: "chr-003", kind: "event", date: "-0058-05-12"},
  {id: "chr-004", kind: "event", date: "-0049"},
  {id: "chr-005", kind: "event", date: "0050"},
  {id: "chr-006", kind: "event"},
];
assert.equal(C.sort(entries).map(e => e.id).join(), "chr-001,chr-002,chr-003,chr-004,chr-005,chr-006");
assert.equal(C.sort(entries.slice().reverse()).map(e => e.id).join(), C.sort(entries).map(e => e.id).join(), "unabhängig von der Reihenfolge");
// 58–50 v. Chr. liegt vollständig vor 49 v. Chr.
const [lo58, hi58] = C.interval("-0058"), [lo50] = C.interval("-0050");
assert.ok(lo58 < hi58 && hi58 < lo50);
// offene Zeitspanne und Erzählzeit
assert.equal(C.bounds({id: "x", kind: "span", from: "-0058"})[1], null);
assert.equal(C.bounds({id: "x", kind: "span", from: "-0058"}, undefined)[0][0], lo58);
assert.deepEqual(JSON.parse(JSON.stringify(C.bounds({id: "x", kind: "event", day: -2}, 100)[0])), [98, 98]);
assert.equal(C.bounds({id: "x", kind: "event", day: -2})[0], null, "Erzählzeit ohne Bezugstag bleibt ohne Datum");

// Achse: Striche ohne Jahr 0, monoton im Maßstab, v. Chr. beschriftet
const ticks = C.ticks(lo58, C.interval("0050")[1], 6);
assert.ok(ticks.length > 1 && ticks.length <= 7, "höchstens die verlangten Striche");
assert.ok(ticks.every(t => t.year !== 0), "kein Jahr 0 auf der Achse");
assert.equal(ticks.map(t => t.day).join(), ticks.map(t => t.day).slice().sort((a, b) => a - b).join(), "Striche laufen vorwärts");
assert.ok(ticks.some(t => t.label.endsWith("v. Chr.")) && ticks.some(t => /^\d+$/.test(t.label)),
  "beide Zählungen auf einer Achse: " + ticks.map(t => t.label).join());
const pos = C.scale(lo58, C.interval("0050")[1], 640);
const xs = ticks.map(t => pos(t.day));
assert.ok(xs.every(x => x >= 0 && x <= 640));
assert.equal(xs.join(), xs.slice().sort((a, b) => a - b).join(), "maßstäblich: gleiche Abstände je Jahr");
const yr = y => pos(C.ordinal(y, 1, 1));
const gl = (yr(-28) - yr(-29)) / (yr(-8) - yr(-9));   // ein Jahr v. Chr. so lang wie ein Jahr n. Chr.
assert.ok(Math.abs(gl - 1) < 0.01, `ein Jahr bleibt ein Jahr (Verhältnis ${gl.toFixed(3)})`);
const html = C.axisHTML(lo58, C.interval("0050")[1], {width: 640, maxTicks: 6, lang: "de"});
assert.match(html, /class="gw-chr-achse"/);
assert.match(html, /58 v\. Chr\./);
assert.doesNotMatch(html, />0</, "kein Jahr 0 beschriftet");
console.log("ok: Buchchronologie vor Christus");

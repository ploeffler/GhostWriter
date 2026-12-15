// Schreibziele und Fortschritt (#656): Anzeigezahlen und kleine Kurve. Aufruf: node apps/web/tests/schreibziele.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const src = fs.readFileSync(path.join(__dirname, "..", "..", "shared", "s20-schreibziele.js"), "utf8");
const ctx = {S:{lib:{books:[]}}, GW_PORTS:{}, esc:String, fmtNum:n => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, "."),
  deDate:iso => { const m = /(\d{4})-(\d{2})-(\d{2})/.exec(iso || ""); return m ? `${m[3]}.${m[2]}.${m[1]}` : ""; },
  Math, Date, Map, Array, JSON, Number, String, RegExp};
vm.runInNewContext(src + "\n;this.__x = {goalStats,goalSpark,goalBox,goalShelf};", ctx);

const progress = {words:140, sections:{total:4, open:1, written:3, approved:2}, goals:{words:1000, deadline:"2027-01-13", label:"Rohfassung"},
  history:[{date:"2026-11-30", words:0}, {date:"2026-12-07", words:70}, {date:"2026-12-14", words:140}]};
const got = ctx.__x.goalStats(progress, progress.goals, new Date("2026-12-14T12:00:00Z"));
assert.equal(got.remaining, 860); assert.equal(got.actualDay, 10); assert.equal(got.neededDay, 29);
assert.equal(got.percent, 14); assert.equal(got.state, "behind");
assert.match(got.text, /noch 860/); assert.match(got.text, /nötig 29\/Tag/); assert.match(got.text, /aktuell 10\/Tag/);
const without = ctx.__x.goalStats({words:42, sections:{total:2, open:1, written:1, approved:0}, history:[], goals:{}}, {}, new Date("2026-12-14T12:00:00Z"));
assert.equal(without.state, "none"); assert.match(without.text, /42 Wörter/);
assert.match(ctx.__x.goalSpark(progress.history), /<svg[^>]*class="gw-goal-spark"/);
assert.match(ctx.__x.goalSpark(progress.history), /<polyline/);
assert.match(ctx.__x.goalBox(progress, progress.goals), /data-gw-goal="1"/);
assert.match(ctx.__x.goalBox(progress, progress.goals), /width:14%/);

// Im Bücherregal landet das Ziel in der Buchkarte, nicht als fremde Leiste auf der Karte (#1325)
let inserted = "";
const bookEl = {dataset:{branch:"buch/a"}, insertAdjacentHTML:(pos, html) => { inserted += html; }};
const cardEl = {querySelector: sel => sel === ".gw-book" ? bookEl : sel === "[data-gw-goal]" ? (inserted ? {} : null) : null};
const shelfEl = {querySelectorAll: sel => sel === ".gw-card" ? [cardEl] : []};
ctx.S.lib.books = [{branch:"buch/a", progress}];
ctx.__x.goalShelf(shelfEl);
assert.match(inserted, /data-gw-goal="1"/);
assert.match(inserted, /Rohfassung/);
ctx.__x.goalShelf(shelfEl);
assert.equal(inserted.match(/data-gw-goal="1"/g).length, 1, "kein zweites Ziel in derselben Karte");
const css = fs.readFileSync(path.join(__dirname, "..", "..", "shared", "app.css"), "utf8");
assert.match(css, /\.gw-book>\.gw-goal\{[^}]*border-top:/);
console.log("schreibziele ok");

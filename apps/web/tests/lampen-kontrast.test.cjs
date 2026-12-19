// Kontrast der Statuslampen (#1493): jeder Zustand bleibt auch am Rand der Lampe sichtbar,
// mindestens 3:1 gegen die Fläche – in Hell und in Dunkel. Aufruf: node apps/web/tests/lampen-kontrast.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), test = require("node:test");
const appCss = fs.readFileSync(path.join(__dirname, "..", "..", "shared", "app.css"), "utf8");
const tokenBlock = appCss.slice(0, appCss.indexOf(":root[data-theme=light]"));
const tokens = new Map([...tokenBlock.matchAll(/(--[a-z0-9-]+):([^;]+);/g)].map(m => [m[1], m[2].trim()]));

const paar = wert => {
  const m = /^light-dark\(([^,]+),([^)]+)\)$/.exec(wert.trim());
  return m ? {hell:m[1].trim(), dunkel:m[2].trim()} : {hell:wert.trim(), dunkel:wert.trim()};
};
const kanal = c => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const leuchte = hex => {
  const h = hex.replace("#", "");
  const [r, g, b] = [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16));
  return 0.2126 * kanal(r) + 0.7152 * kanal(g) + 0.0722 * kanal(b);
};
const kontrast = (a, b) => {
  const [x, y] = [leuchte(a), leuchte(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};

const lampen = {
  "Kopfzeile ok": "--status-ok",
  "Figurengespräch ok": "--status-ok-alt",
  "Kopfzeile und Figurengespräch verbindet": "--status-busy-alt",
  "Kopfzeile nicht eingerichtet": "--status-warn-strong",
  "Kopfzeile Fehler": "--status-err",
  "Figurengespräch Fehler": "--status-err-alt",
};

test("jede Statuslampe erreicht 3:1 gegen die Fläche, in Hell und in Dunkel", () => {
  const flaeche = paar(tokens.get("--surface-1"));
  for (const [name, token] of Object.entries(lampen)){
    const wert = tokens.get(token);
    assert.ok(wert, `Token ${token} fehlt im Design-Vertrag`);
    const farbe = paar(wert);
    for (const thema of ["hell", "dunkel"]){
      const verhaeltnis = kontrast(farbe[thema], flaeche[thema]);
      assert.ok(verhaeltnis >= 3,
        `${name} (${token}) in ${thema}: ${verhaeltnis.toFixed(2)}:1 – verlangt sind mindestens 3:1`);
    }
  }
});

test("verbindet ist in Kopfzeile und Figurengespräch dieselbe Farbe", () => {
  const kopf = fs.readFileSync(path.join(__dirname, "..", "lampen.css"), "utf8");
  const kopfZeile = /\.kistatus\[data-state="busy"\] \.kistatus-lamp\{[^}]*background:var\((--[a-z0-9-]+)\)/.exec(kopf);
  const chatZeile = /\.gw-figchat-lamp\[data-state="busy"\]\{[^}]*background:var\((--[a-z0-9-]+)\)/.exec(kopf);
  assert.ok(kopfZeile && chatZeile, "beide Lampen nennen ihre Farbe");
  assert.equal(kopfZeile[1], chatZeile[1], "eine Farbe für „verbindet“ (#1493)");
});

test("Bewegung ist bei reduzierter Bewegung abgeschaltet", () => {
  const kopf = fs.readFileSync(path.join(__dirname, "..", "lampen.css"), "utf8");
  const block = /@media \(prefers-reduced-motion:reduce\)\{([\s\S]*?)\n\}/.exec(kopf);
  assert.ok(block, "Regel für reduzierte Bewegung fehlt");
  assert.match(block[1], /gw-lamp-pulse|animation:none/, "die Lampe steht still");
  assert.match(block[1], /gw-dots i/, "die Punkte stehen still");
});

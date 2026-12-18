// Update-, Netz- und Leiste „Ungesicherte Änderungen“ (#864) in hellem und dunklem Design lesbar (#858). Aufruf: node apps/web/tests/leisten.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path");
const read = f => fs.readFileSync(path.join(__dirname, "..", "..", f), "utf8");
const appCss = read("shared/app.css"), webCss = read("web/kopfzeile.css");

const rule = (css, selector) => {
  const start = css.indexOf("\n" + selector + "{") >= 0 ? css.indexOf("\n" + selector + "{") + 1 : (css.startsWith(selector + "{") ? 0 : -1);
  assert.ok(start >= 0, "Regel fehlt: " + selector);
  return css.slice(css.indexOf("{", start) + 1, css.indexOf("}", start));
};
const decl = (body, prop) => { const m = body.match(new RegExp("(?:^|;)\\s*" + prop + ":([^;]+)")); return m ? m[1].trim() : null; };

// Farbwerte des Schemas aus app.css: --name:light-dark(hell,dunkel)
const vars = {};
for (const m of appCss.matchAll(/(--[a-z0-9-]+):light-dark\(\s*(#[0-9a-fA-F]{3,6})\s*,\s*(#[0-9a-fA-F]{3,6})\s*\)/g)) vars[m[1]] = [m[2], m[3]];

const pair = value => {
  assert.ok(value, "Wert fehlt");
  let m = value.match(/^light-dark\(\s*(#[0-9a-fA-F]{3,6})\s*,\s*(#[0-9a-fA-F]{3,6})\s*\)$/);
  if (m) return [m[1], m[2]];
  m = value.match(/^var\((--[a-z0-9-]+)(?:,\s*(#[0-9a-fA-F]{3,6}))?\)$/);
  if (m && vars[m[1]]) return vars[m[1]];
  m = value.match(/^#[0-9a-fA-F]{3,6}$/);
  if (m) return [value, value];
  assert.fail("nicht auswertbar (fest oder unbekannt): " + value);
};
const rgb = hex => { let h = hex.slice(1); if (h.length === 3) h = [...h].map(c => c + c).join(""); return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16) / 255); };
const lum = hex => { const [r, g, b] = rgb(hex).map(c => c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const SCHEMES = ["hell", "dunkel"];

// .btn hat eine eigene Textfarbe und hängt nicht von der Browservorgabe ab
assert.equal(decl(rule(appCss, ".btn"), "color"), "var(--text-primary)");

// Leisten: Grund, Text und Rand folgen dem Schema (kein fester heller Wert), Text gut lesbar
const bars = {
  "Update-Leiste": rule(webCss, ".updatebar"),
  "Netzleiste offline": rule(webCss, ".netbar.off"),
  "Leiste Ungesicherte Änderungen": rule(webCss, ".unsavedbar"),
};
for (const [name, body] of Object.entries(bars)) {
  const bg = pair(decl(body, "background")), fg = pair(decl(body, "color"));
  assert.notDeepEqual(bg[0], bg[1], name + ": Grund folgt dem Schema nicht");
  assert.notDeepEqual(fg[0], fg[1], name + ": Textfarbe folgt dem Schema nicht");
  SCHEMES.forEach((s, i) => assert.ok(contrast(bg[i], fg[i]) >= 4.5, name + " (" + s + "): Kontrast " + contrast(bg[i], fg[i]).toFixed(2)));
}
{ const border = pair(decl(rule(webCss, ".updatebar"), "border-bottom").match(/var\(--[a-z0-9-]+\)/)[0]); assert.notDeepEqual(border[0], border[1], "Rand der Update-Leiste folgt dem Schema nicht"); }

{ const border = pair(decl(rule(webCss, ".unsavedbar"), "border-bottom").match(/var\(--[a-z0-9-]+\)/)[0]); assert.notDeepEqual(border[0], border[1], "Rand der Leiste Ungesicherte Änderungen folgt dem Schema nicht"); }

// Normale Netzleiste (online) nutzt schon die Schemafarben
{
  const body = rule(webCss, ".netbar"), bg = pair(decl(body, "background").replace(/,#[0-9a-fA-F]+\)$/, ")")), fg = pair(decl(body, "color").replace(/,#[0-9a-fA-F]+\)$/, ")"));
  SCHEMES.forEach((s, i) => assert.ok(contrast(bg[i], fg[i]) >= 4.5, "Netzleiste (" + s + "): Kontrast"));
}

// Knöpfe in den Leisten: eigene Text- und Grundfarbe, gut lesbar und vom Leistengrund unterscheidbar; „Später“ übernimmt die Leistenfarbe
const btn = rule(webCss, ".updatebar .btn,.netbar .btn");
const btnBg = pair(decl(btn, "background")), btnFg = pair(decl(btn, "color"));
SCHEMES.forEach((s, i) => {
  assert.ok(contrast(btnBg[i], btnFg[i]) >= 4.5, "Knopf (" + s + "): Kontrast " + contrast(btnBg[i], btnFg[i]).toFixed(2));
  for (const [name, body] of Object.entries(bars)) {
    const bg = pair(decl(body, "background"))[i];
    assert.notEqual(btnBg[i].toLowerCase(), bg.toLowerCase(), "Knopf hebt sich in der " + name + " (" + s + ") nicht vom Grund ab");
  }
});
assert.equal(decl(rule(webCss, ".updatebar .link,.netbar .link"), "color"), "inherit");
console.log("leisten.test.cjs: ok");

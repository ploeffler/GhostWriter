// Design-Varianten (#1447): Standard plus Papier, Kontrast und Ozean als reine Tokensätze.
// Aufruf: node apps/web/tests/design-varianten.test.cjs
// Browsermessung: GW_TEST_PLAYWRIGHT=/tmp/pw/node_modules/playwright-core GW_TEST_BROWSER=/usr/bin/chromium node apps/web/tests/design-varianten.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), test = require("node:test");
const root = path.join(__dirname, ".."), shared = path.join(root, "..", "shared");
const read = f => fs.readFileSync(path.join(root, f), "utf8");
const appCss = fs.readFileSync(path.join(shared, "app.css"), "utf8");
const variants = read("design-varianten.css");
const designs = ["standard", "papier", "kontrast", "ozean"];

const tokenText = appCss.slice(0, appCss.indexOf(":root[data-theme=light]"));
const colorTokens = [...new Set([...tokenText.matchAll(/--([a-z0-9-]+):([^;]+);/g)]
  .filter(m => /light-dark\(|#[0-9a-fA-F]{3,8}|rgba?\(/.test(m[2]) && !/^(font-|radius|gap-|pad-)/.test(m[1]))
  .map(m => m[1]))];

test("Varianten sind reine Variablensätze ohne Struktur", () => {
  assert.equal(designs.length, 4);
  const blocks = [...variants.matchAll(/:root\[data-design="(papier|kontrast|ozean)"\]\{([^}]*)\}/g)];
  assert.equal(blocks.length, 3, "genau drei zusätzliche Varianten");
  for (const [, name, body] of blocks) {
    assert.equal(/[{}]/.test(body), false, `${name}: keine verschachtelten Regeln`);
    const decls = new Set([...body.matchAll(/--([a-z0-9-]+):/g)].map(m => m[1]));
    for (const token of colorTokens) assert.ok(decls.has(token), `${name}: Token --${token} fehlt`);
  }
  const rest = variants.replace(/:root\[data-design="(papier|kontrast|ozean)"\]\{[^}]*\}/g, "").replace(/\/\*[\s\S]*?\*\//g, "").trim();
  assert.equal(rest, "", "keine Selektor- oder Strukturregeln außerhalb der Tokensätze");
  assert.equal(/data-design="standard"/.test(variants), false, "Standard bleibt der Vorgabesatz ohne Attribut");
});

test("Einbindung über die Integration, Auswahl nur im eigenen Modul", () => {
  const src = read("index.src.html");
  const order = [...src.matchAll(/^@@include (\S+)@@$/gm)].map(m => m[1]);
  assert.ok(order.includes("design-varianten.css"), "design-varianten.css fehlt in index.src.html");
  assert.ok(order.indexOf("design-varianten.css") > order.indexOf("buch-breit.css"), "Varianten kommen nach den Grundstilen");
  // #1033: Die Vorlage setzt die gemerkte Gestaltung nur vorab (kein Sprung beim ersten Bild); die Auswahl
  // selbst steht ausschließlich in design-auswahl-web.js.
  assert.equal(/GW_DESIGNS|GW_DESIGN_IDS/.test(src), false, "keine zweite Designliste in der Vorlage");
  assert.equal([...src.matchAll(/data-act="gw-design"/g)].length, 0, "keine Auswahlzeile in der Vorlage");
});

const fixture = css => `<!doctype html><html lang="de"><head><meta charset="utf-8"><style>${css}</style></head><body>
<div class="netbar off">offline</div><div class="updatebar">Update</div><div class="unsavedbar">Ungesichert</div>
<header><button class="gear" id="focus-target">Fokus</button><div class="kistatus" data-state="ok"><span class="kistatus-lamp"></span></div><div class="kistatus" data-state="err"><span class="kistatus-lamp"></span></div><div class="kistatus" data-state="warn"><span class="kistatus-lamp"></span></div><div class="kistatus" data-state="busy"><span class="kistatus-lamp"></span></div><div class="kistatus" data-state="idle"><span class="kistatus-lamp"></span></div></header>
<main><div class="one"><div class="card"><p>Text</p><p class="dim">Gedämpft</p><a class="link" href="#">Link</a><button class="btn pri">Primär</button></div>
<div class="note warn">Warnung</div><div class="note err">Fehler</div><div class="note ok">Erfolg</div><div class="gw-bs-warn">Bausteinwarnung</div>
<div class="gw-sn-item cur">Kapitel</div><div class="card" id="figkarte"><div class="gw-figchat-lamp" data-state="ok"></div><div class="gw-figchat-lamp" data-state="busy"></div><div class="gw-figchat-lamp" data-state="init"></div><div class="gw-figchat-lamp" data-state="err"></div></div>
<div id="errtoast">Meldung <a class="link">Toast-Link</a></div>
<div class="EasyMDEContainer"><div class="CodeMirror"><div class="CodeMirror-selected">Auswahl</div><span class="cm-gw-marker">Marker</span></div></div>
<div class="gw-milkdown"><div class="ProseMirror"><p>Absatz</p><blockquote>Zitat</blockquote><code>Stelle</code><pre>Block</pre></div></div>
</div></main></body></html>`;

const rgb = s => { const m = String(s).match(/rgba?\(([^)]+)\)/); assert.ok(m, "keine Farbe: " + s); return m[1].split(",").slice(0,3).map(x => Number(x.trim()) / 255); };
const lum = s => { const [r,g,b] = rgb(s).map(c => c <= .03928 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4); return .2126*r + .7152*g + .0722*b; };
const ratio = (a,b) => { const [x,y] = [lum(a), lum(b)].sort((p,q) => q - p); return (x + .05) / (y + .05); };

const hex = s => { const m = String(s).trim().match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i); assert.ok(m, "keine Farbe: " + s);
  const v = m[1].length === 3 ? m[1].split("").map(c => c + c).join("") : m[1];
  return [0, 2, 4].map(i => parseInt(v.slice(i, i + 2), 16) / 255); };
const ratioHex = (a, b) => { const [x, y] = [a, b].map(v => { const [r, g, bl] = hex(v).map(c => c <= .03928 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4); return .2126*r + .7152*g + .0722*bl; }).sort((p, q) => q - p); return (x + .05) / (y + .05); };
const token = (body, name) => { const m = String(body).match(new RegExp("--" + name + ":([^;}]+)")); return m ? m[1].trim() : null; };
const perTheme = (value, theme) => { const m = String(value).match(/light-dark\(\s*([^,]+),\s*([^)]+)\)/); return (m ? (theme === "light" ? m[1] : m[2]) : String(value)).trim(); };
const variantBody = name => { const m = variants.match(new RegExp(':root\\[data-design="' + name + '"\\]\\{([^}]*)\\}')); return m ? m[1] : ""; };

// #1800: Der Warntext der Kopfzeile stand im Standard-Design als einzelner Wert im Token und blieb im dunklen
// Thema dunkelbraun (2,23:1). Geprüft werden die Tokensätze selbst, ohne Browser.
test("Warntext der Kopfzeile: mindestens 4,5:1 in allen acht Kombinationen (#1800)", () => {
  for (const design of designs) {
    const own = design === "standard" ? "" : variantBody(design);
    assert.ok(design === "standard" || own, `${design}: Tokensatz fehlt`);
    const wert = name => token(own, name) || token(tokenText, name);
    for (const theme of ["light", "dark"]) {
      const fg = perTheme(wert("status-warn-text"), theme);
      const bg = perTheme(wert("surface-1"), theme);
      const target = design === "kontrast" ? 7 : 4.5;
      const v = ratioHex(fg, bg);
      assert.ok(v + 1e-9 >= target, `${design}/${theme}: Warntext ${fg} auf ${bg} = ${v.toFixed(2)}:1, Ziel ${target}:1`);
    }
  }
});

test("Acht Kombinationen hell/dunkel: Text, Bedienung, Fokus, Auswahl, Markierungen", async t => {
  let chromium;
  try { ({chromium} = require(process.env.GW_TEST_PLAYWRIGHT || "playwright-core")); }
  catch { return t.skip("playwright-core fehlt; Browsermessung mit GW_TEST_PLAYWRIGHT ausführen"); }
  let browser;
  try { browser = await chromium.launch({executablePath: process.env.GW_TEST_BROWSER || "/usr/bin/chromium", args:["--no-sandbox"]}); }
  catch { return t.skip("Chromium fehlt; Browsermessung mit GW_TEST_BROWSER ausführen"); }
  const css = [appCss, ...["web.css","kopfzeile.css","lampen.css","konten.css","einstellungen.css","regal.css","abschnitt.css","kapitel.css","buch.css","figuren.css","laeufe.css","dialoge.css","spaltengeruest.css","kapitel-tags.css","figur-kopf.css","figur-breit.css","beziehungen.css","figuren-chips.css","buch-chronologie.css","sandbox-wach.css","gespraeche-aufraeumen.css","fortschritt.css"].map(read), read("buch-breit.css"), variants, read("vendor/easymde.min.css"), read("vendor/milkdown.css")].join("\n");
  const get = (page, sel, props) => page.locator(sel).first().evaluate((n, p) => { const s = getComputedStyle(n); return Object.fromEntries(p.map(k => [k, s[k]])); }, props);
  const pairs = [
    ["body", "body", "color", "backgroundColor", "text"],
    [".card", ".card", "color", "backgroundColor", "text"],
    [".dim", ".card", "color", "backgroundColor", "text"],
    [".link", ".card", "color", "backgroundColor", "text"],
    [".note.warn", ".note.warn", "color", "backgroundColor", "text"],
    [".note.err", ".note.err", "color", "backgroundColor", "text"],
    [".note.ok", ".note.ok", "color", "backgroundColor", "text"],
    [".gw-bs-warn", ".gw-bs-warn", "color", "backgroundColor", "text"],
    [".netbar.off", ".netbar.off", "color", "backgroundColor", "text"],
    [".updatebar", ".updatebar", "color", "backgroundColor", "text"],
    [".unsavedbar", ".unsavedbar", "color", "backgroundColor", "text"],
    ["#errtoast", "#errtoast", "color", "backgroundColor", "text"],
    ["#errtoast .link", "#errtoast", "color", "backgroundColor", "text"],
    [".CodeMirror", ".CodeMirror", "color", "backgroundColor", "text"],
    [".gw-milkdown .ProseMirror p", ".gw-milkdown", "color", "backgroundColor", "text"],
    [".gw-milkdown .ProseMirror blockquote", ".gw-milkdown", "color", "backgroundColor", "text"],
    [".gw-milkdown .ProseMirror code", ".gw-milkdown .ProseMirror code", "color", "backgroundColor", "text"],
    [".gw-milkdown .ProseMirror pre", ".gw-milkdown .ProseMirror pre", "color", "backgroundColor", "text"],
    [".CodeMirror-selected", ".CodeMirror", "color", "backgroundColor", "control"],
    [".cm-gw-marker", ".cm-gw-marker", "color", "backgroundColor", "control"],
    [".btn.pri", ".btn.pri", "color", "backgroundColor", "button"],
  ];
  const measured = [];
  let standardLightBody = null;
  // Handy und Rechner (#1033): dieselben acht Kombinationen bei 360 und 1280 px messen.
  const EDITOR_FLÄCHE = {
    standard:{light:"rgb(255, 255, 255)", dark:"rgb(38, 38, 36)"},
    papier:{light:"rgb(251, 247, 238)", dark:"rgb(38, 33, 27)"},
    kontrast:{light:"rgb(255, 255, 255)", dark:"rgb(0, 0, 0)"},
    ozean:{light:"rgb(255, 255, 255)", dark:"rgb(19, 38, 45)"}
  };
  try {
    for (const width of [360, 1280]) for (const design of designs) for (const theme of ["light", "dark"]) {
      const page = await browser.newPage({viewport:{width, height:900}});
      await page.emulateMedia({colorScheme:theme});
      await page.setContent(fixture(css), {waitUntil:"load"});
      await page.evaluate(({d, t}) => { document.documentElement.dataset.theme = t; if (d !== "standard") document.documentElement.dataset.design = d; else delete document.documentElement.dataset.design; }, {d:design, t:theme});
      await page.waitForTimeout(20);
      const high = design === "kontrast";
      const textTarget = high ? 7 : 4.5;
      const controlTarget = high ? 4.5 : 3;
      const buttonTarget = design === "standard" ? 3 : 4.5;
      for (const [name, bgSel, fgProp, bgProp, kind] of pairs) {
        const fg = (await get(page, name, [fgProp]))[fgProp];
        const bg = (await get(page, bgSel, [bgProp]))[bgProp];
        const v = ratio(fg, bg);
        const target = kind === "button" ? buttonTarget : kind === "control" ? controlTarget : textTarget;
        assert.ok(v + 1e-9 >= target, `${design}/${theme} @${width}: ${name} ${fgProp} auf ${bgSel} = ${v.toFixed(2)}:1, Ziel ${target}:1`);
      }
      const brand = await get(page, ".btn.pri", ["backgroundColor"]);
      const card = await get(page, ".card", ["backgroundColor"]);
      assert.ok(ratio(brand.backgroundColor, card.backgroundColor) + 1e-9 >= controlTarget, `${design}/${theme} @${width}: Primärknopf hebt sich nicht ab`);
      const lamps = [".kistatus[data-state=ok] .kistatus-lamp", ".kistatus[data-state=err] .kistatus-lamp", ".kistatus[data-state=warn] .kistatus-lamp", ".kistatus[data-state=busy] .kistatus-lamp", ".kistatus[data-state=idle] .kistatus-lamp"];
      const figLamps = ["#figkarte .gw-figchat-lamp[data-state=ok]", "#figkarte .gw-figchat-lamp[data-state=busy]", "#figkarte .gw-figchat-lamp[data-state=init]", "#figkarte .gw-figchat-lamp[data-state=err]"];
      // Jede Lampe wird gegen die Fläche gemessen, auf der sie sitzt (#1622): die fünf Zustände der Kopfzeile
      // (ok, err, warn, busy, grau = bereit) gegen den Kopf, die vier der Figurenkarte gegen ihre Karte.
      const kopf = (await get(page, "header", ["backgroundColor"])).backgroundColor;
      const figkarte = (await get(page, "#figkarte", ["backgroundColor"])).backgroundColor;
      let lampMessungen = 0;
      for (const [sel, flaeche, flaecheName] of lamps.map(x => [x, kopf, "Kopfzeile"]).concat(figLamps.map(x => [x, figkarte, "Figurenkarte"]))) {
        const c = (await get(page, sel, ["backgroundColor"])).backgroundColor;
        const v = ratio(c, flaeche);
        if (process.env.GW_KONTRAST_LOG) console.log(`${design}/${theme} ${sel} ${c} auf ${flaeche} = ${v.toFixed(2)}:1`);
        assert.ok(v + 1e-9 >= controlTarget, `${design}/${theme} @${width}: ${sel} auf der ${flaecheName} = ${v.toFixed(2)}:1, Ziel ${controlTarget}:1`);
        lampMessungen++;
      }
      assert.equal(lampMessungen, 9, `${design}/${theme} @${width}: fünf Lampen der Kopfzeile und vier der Figurenkarte messen`);
      // #1800: auch die Zustandswörter selbst gegen den Kopf messen, nicht nur die Lampe.
      for (const zustand of ["ok", "err", "warn", "busy", "idle"]) {
        const sel = `.kistatus[data-state=${zustand}]`;
        const farbe = (await get(page, sel, ["color"])).color;
        const v = ratio(farbe, kopf);
        if (process.env.GW_KONTRAST_LOG) console.log(`${design}/${theme} ${sel} ${farbe} auf Kopf = ${v.toFixed(2)}:1`);
        assert.ok(v + 1e-9 >= textTarget, `${design}/${theme} @${width}: Zustandstext ${zustand} ${farbe} auf dem Kopf = ${v.toFixed(2)}:1, Ziel ${textTarget}:1`);
      }
      await page.evaluate(() => document.querySelector("#focus-target").focus());
      await page.keyboard.press("Shift+Tab"); await page.keyboard.press("Tab");
      const f = await page.evaluate(() => { const n = document.activeElement, s = getComputedStyle(n); return {id:n.id, outlineColor:s.outlineColor, outlineWidth:s.outlineWidth, headerBg:getComputedStyle(document.querySelector("header")).backgroundColor}; });
      assert.equal(f.id, "focus-target");
      assert.equal(f.outlineWidth, "2px");
      assert.ok(ratio(f.outlineColor, f.headerBg) + 1e-9 >= controlTarget, `${design}/${theme} @${width}: Fokus ${f.outlineColor} auf ${f.headerBg}`);
      // Der Editor folgt dem Design (#1033): Fläche und Schrift des Editors kommen aus den Tokens des Satzes,
      // nicht aus dem Herstellerstil des Editors.
      const editor = await get(page, ".CodeMirror", ["backgroundColor", "fontFamily"]);
      assert.equal(editor.backgroundColor, EDITOR_FLÄCHE[design][theme], `${design}/${theme} @${width}: Editorfläche folgt dem Design`);
      assert.equal(/Georgia/.test(editor.fontFamily), design === "papier", `${design}/${theme} @${width}: Editorschrift folgt dem Design`);
      const milkdown = await get(page, ".gw-milkdown", ["backgroundColor", "fontFamily"]);
      assert.equal(milkdown.backgroundColor, EDITOR_FLÄCHE[design][theme], `${design}/${theme} @${width}: Milkdown-Fläche folgt dem Design`);
      assert.equal(/Georgia/.test(milkdown.fontFamily), design === "papier", `${design}/${theme} @${width}: Milkdown-Schrift folgt dem Design`);
      if (design === "standard" && theme === "light" && width === 1280) standardLightBody = (await get(page, "body", ["backgroundColor"])).backgroundColor;
      measured.push(`${design}/${theme}@${width}`);
      await page.close();
    }
    assert.equal(measured.length, 16, "acht Kombinationen bei 360 und 1280 px gemessen");
    const page = await browser.newPage();
    await page.emulateMedia({colorScheme:"light"});
    await page.setContent(fixture(css), {waitUntil:"load"});
    await page.evaluate(() => { document.documentElement.dataset.theme = "light"; document.documentElement.dataset.design = "ozean"; });
    await page.evaluate(() => { delete document.documentElement.dataset.design; });
    assert.equal((await get(page, "body", ["backgroundColor"])).backgroundColor, standardLightBody, "Zurücknehmen führt zum Standard");
    await page.close();
  } finally { await browser.close(); }
});

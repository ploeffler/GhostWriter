// Design-Vertrag (#1446): Farben, Flächen und Schriften kommen aus Tokens; das Aussehen bleibt gleich.
// Aufruf: node apps/web/tests/design-variablen.test.cjs
// Browsermessung: GW_TEST_PLAYWRIGHT=/tmp/pw/node_modules/playwright-core GW_TEST_BROWSER=/usr/bin/chromium node apps/web/tests/design-variablen.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), test = require("node:test");
const root = path.join(__dirname, ".."), shared = path.join(root, "..", "shared");
const read = f => fs.readFileSync(path.join(root, f), "utf8");
const appCss = fs.readFileSync(path.join(shared, "app.css"), "utf8");
const WEB_TEILE = ["web.css","kopfzeile.css","lampen.css","konten.css","einstellungen.css","regal.css","abschnitt.css","kapitel.css","buch.css","figuren.css","laeufe.css","dialoge.css","spaltengeruest.css","kapitel-tags.css","figur-kopf.css","figur-breit.css","beziehungen.css","figuren-chips.css","buch-chronologie.css","sandbox-wach.css","gespraeche-aufraeumen.css","fortschritt.css"];
const webCss = WEB_TEILE.map(read).join("\n"), breitCss = read("buch-breit.css");
const jsFiles = fs.readdirSync(root).filter(f => f.endsWith("-web.js")).sort().concat(["editor-web.js", "milkdown-editor-web.js"]);
const sharedJs = fs.readdirSync(shared).filter(f => f.endsWith(".js")).sort().map(f => path.join(shared, f));
const stripCss = s => s.replace(/\/\*[\s\S]*?\*\//g, "");
const stripJs = s => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
const appBody = appCss.slice(appCss.indexOf(":root[data-theme=light]"));
const tokenBlock = appCss.slice(0, appCss.indexOf(":root[data-theme=light]"));
const tokens = new Map([...tokenBlock.matchAll(/(--[a-z0-9-]+):([^;]+);/g)].map(m => [m[1], m[2].trim()]));

const colorLiteral = /#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(|light-dark\(/;
const fontLiteral = /\b\d+(?:\.\d+)?px\b/;
const colorDecl = /(?:color|background(?:-color)?|border(?:-(?:top|right|bottom|left))?(?:-color)?|outline(?:-color)?|box-shadow|fill|stroke|text-decoration-color)\s*:\s*([^;}"'\n]+)/gi;
const fontDecl = /(?:font-size|font-family|font)\s*:\s*([^;}"'\n]+)/gi;

function scanCss(name, css){
  const out = [], body = stripCss(css);
  for (const m of body.matchAll(colorDecl)) if (colorLiteral.test(m[1])) out.push(`${name}: ${m[0].trim()}`);
  for (const m of body.matchAll(fontDecl)){
    const v = m[1].trim();
    if (fontLiteral.test(v) || (/^font-family\s*:/i.test(m[0]) && !/^var\(/.test(v))) out.push(`${name}: ${m[0].trim()}`);
  }
  return out;
}
function scanJs(name, src){
  const out = [], body = stripJs(src);
  for (const m of body.matchAll(colorDecl)) if (colorLiteral.test(m[1])) out.push(`${name}: ${m[0].trim().slice(0, 140)}`);
  for (const m of body.matchAll(fontDecl)){
    const v = m[1].trim();
    if (fontLiteral.test(v) || (/^font-family\s*:/i.test(m[0]) && !/^var\(/.test(v))) out.push(`${name}: ${m[0].trim().slice(0, 140)}`);
  }
  return out;
}

const required = {
  "--font-0":"0px", "--font-11":"11px", "--font-12":"12px", "--font-13":"13px", "--font-14":"14px", "--font-15":"15px",
  "--font-16":"16px", "--font-17":"17px", "--font-18":"18px", "--font-19":"19px", "--font-20":"20px", "--font-22":"22px", "--font-26":"26px",
  "--font-ui":'system-ui,-apple-system,"Segoe UI",sans-serif', "--font-mono-plain":"ui-monospace,monospace",
  "--brand":"#e8731c", "--text-inverse":"#fff", "--text-on-brand":"#fff", "--text-faint":"#777", "--text-accent-strong":"#b45309",
  "--text-danger-strong":"#b91c1c", "--text-warning-strong":"#c25a00", "--text-warning-soft":"#9a6b00", "--text-editor":"#263238",
  "--surface-chat":"#f4f1e8", "--surface-lock":"#fbfaf7", "--surface-toast":"#3d1f0a", "--text-toast-link":"#ffd9b8",
  "--status-ok":"#1e8e3e", "--status-ok-ring":"rgba(30,142,62,.3)", "--status-ok-alt":"#0f8a43", "--status-ok-alt-ring":"rgba(15,138,67,.3)",
  "--status-err":"light-dark(#c62828,#ff9c9c)", "--status-err-ring":"light-dark(rgba(198,40,40,.18),rgba(255,156,156,.22))",
  "--status-err-alt":"light-dark(#c43d3d,#ffa8a8)", "--status-err-alt-ring":"light-dark(rgba(196,61,61,.18),rgba(255,168,168,.22))",
  "--status-warn":"light-dark(#a06a00,#e0a100)", "--status-warn-strong":"light-dark(#a06a00,#e8b44a)",
  "--status-warn-ring":"light-dark(rgba(160,106,0,.22),rgba(232,180,74,.22))", "--status-warn-text":"light-dark(#8a4b00,#f0c56b)",
  "--status-busy":"#1565c0", "--status-busy-ring":"rgba(21,101,192,.2)", "--status-busy-alt":"light-dark(#a85a00,#e8a24a)", "--status-busy-alt-ring":"light-dark(rgba(168,90,0,.3),rgba(232,162,74,.3))",
  "--status-ready":"#b7791f", "--status-ki-ok":"#15803d", "--status-ki-idle":"#6b7280", "--status-recording":"#c0392b", "--status-goal-done":"#3f8f5f",
  "--shadow-panel":"0 2px 10px rgba(0,0,0,.18)", "--shadow-modal":"0 8px 30px rgba(0,0,0,.25)", "--shadow-toast":"0 2px 12px rgba(0,0,0,.2)", "--overlay-scrim":"rgba(0,0,0,.45)",
  "--update-bg":"light-dark(#e8f1ff,#1b2a40)", "--update-text":"light-dark(#173b68,#d6e6ff)", "--update-border":"light-dark(#b5c9e8,#3a5580)",
  "--netbar-off-bg":"light-dark(#fdecc8,#3a2d0f)", "--netbar-off-text":"light-dark(#5c3d00,#f5d08a)",
  "--unsaved-bg":"light-dark(#fde4d3,#3d2210)", "--unsaved-text":"light-dark(#5a2200,#ffd9bf)", "--unsaved-border":"light-dark(#e8731c,#b4561a)",
  "--logo-a":"light-dark(#6B7280,#D1D5DB)", "--logo-b":"#F07F2E", "--logo-c":"light-dark(#374151,#F3F4F6)", "--logo-w":"light-dark(#4F9D69,#6FBF8A)", "--logo-d":"light-dark(#F3F4F6,#374151)",
};

test("Design-Vertrag: Tokens stehen vollständig in app.css", () => {
  for (const [name, value] of Object.entries(required)) assert.equal(tokens.get(name), value, `${name} fehlt oder hat einen anderen Wert`);
  assert.equal(/--font-11:/.test(webCss), false, "Schriftskala nicht doppelt in web.css");
  assert.match(appCss, /body\{[^}]*font:var\(--font-16\)\/1\.5 var\(--font-ui\)/, "Body nutzt Schriftskala und UI-Schrift");
});

test("Design-Vertrag: keine festen Farben und Schriften in den Webflächen", () => {
  const violations = [].concat(scanCss("app.css", appBody), ...WEB_TEILE.map(f => scanCss(f, read(f))), scanCss("buch-breit.css", breitCss));
  for (const f of jsFiles) violations.push(...scanJs(f, read(f)));
  for (const f of sharedJs) violations.push(...scanJs(path.basename(f), fs.readFileSync(f, "utf8")));
  assert.deepEqual(violations, [], "Feste Werte gefunden; als Token in app.css aufnehmen:\n" + violations.join("\n"));
});

test("Design-Vertrag: keine Farb-Fallbacks mehr in var()", () => {
  const all = [appBody, webCss, breitCss].concat(jsFiles.map(read), sharedJs.map(f => fs.readFileSync(f, "utf8"))).join("\n");
  const found = [...all.matchAll(/var\(--[a-z0-9-]+,\s*(?:#[0-9a-fA-F]{3,8}|rgba?\(|hsla?\(|light-dark\()/g)].map(m => m[0]);
  assert.deepEqual(found, [], "Fallback-Farbe in var(): " + found.join(", "));
});

test("Ausnahmen sind begründet und bleiben außerhalb dieses Schritts", () => {
  const exceptions = [
    ["apps/web/index.src.html", "Integration/UI-Vorlage: meta theme-color, Icon-Daten-URI und ein Inline-font-size; nicht in #1446 umgebaut"],
    ["apps/web/vendor/**", "Fremd-Editor und UI-Vorlagen; nur belegte Overrides in den Ansichtsdateien"],
    ["apps/web/vendor/gw-lite.js", "UI-Vorlagen aus ghostwriter-ui; Änderungen dort mit Pin-Update, nicht in diesem Schritt"],
    ["apps/web/icons/**", "Bild-Assets"],
    ["apps/web/manifest.webmanifest", "PWA-Asset/Farbe"],
    ["apps/web/index.html", "gebaut aus index.src.html"],
  ];
  assert.equal(exceptions.length, 6);
  const src = read("index.src.html");
  assert.match(src, /name="theme-color" content="#e8731c"/, "Integrationsfarbe bleibt sichtbar");
  assert.match(src, /style="font-size:13px"/, "Inline-Schrift der Vorlage bleibt sichtbar");
});

const fixture = css => `<!doctype html><html lang="de"><head><meta charset="utf-8"><style>${css}</style></head><body>
<div class="netbar">Netz</div><div class="netbar off">offline</div><div class="updatebar">Update</div><div class="unsavedbar">Ungesichert</div>
<header><button class="brand"><svg><path class="logo-a"/><path class="logo-b"/><path class="logo-c"/><path class="logo-w"/><circle class="logo-d"/></svg>GhostWriter</button><button class="kistatus" data-state="ok"><span class="kistatus-lamp"></span></button><button class="kistatus" data-state="err"><span class="kistatus-lamp"></span></button><button class="gear" id="focus-target">Fokus</button></header>
<main><div class="one"><div class="card"><button class="btn">Knopf</button><button class="btn pri">Primär</button></div>
<div id="gw-regal"><div data-gw-head><button class="gw-regal-btn">A</button><button class="gw-regal-btn gw-regal-primary">B</button></div><div class="gw-card"><details class="gw-eds2"><summary>Auflagen</summary></details></div></div>
<div class="gw-goal done"><div class="gw-goal-bar"><i></i></div></div>
<div class="set-st ok"><span class="set-dot"></span></div><div class="set-st warn"><span class="set-dot"></span></div><div class="set-st err"><span class="set-dot"></span></div>
<div class="gw-sn-item cur">Kapitel</div><div class="gw-sn-subitem warn"><span class="gw-sn-subt">Unter</span></div><div class="gw-figchat-lamp" data-state="ok"></div><div class="gw-figchat-lamp" data-state="err"></div>
<div class="ki-modal"><div class="ki-modal-box">Modal</div></div>
<div class="gw-md-toolbar"><button class="gw-md-tool" aria-pressed="true">B</button></div>
<div class="EasyMDEContainer"><div class="CodeMirror"><div class="CodeMirror-selected">Auswahl</div><span class="cm-gw-marker">Marker</span></div></div>
</div></main></body></html>`;

test("Computed Styles 360/1280 hell/dunkel: Regal, Einstellungen, Abschnitt, Editor", async t => {
  let chromium;
  try { ({chromium} = require(process.env.GW_TEST_PLAYWRIGHT || "playwright-core")); }
  catch { return t.skip("playwright-core fehlt; Browsermessung mit GW_TEST_PLAYWRIGHT ausführen"); }
  let browser;
  try { browser = await chromium.launch({executablePath: process.env.GW_TEST_BROWSER || "/usr/bin/chromium", args:["--no-sandbox"]}); }
  catch { return t.skip("Chromium fehlt; Browsermessung mit GW_TEST_BROWSER ausführen"); }
  const css = [appCss, webCss, breitCss, read("vendor/easymde.min.css")].join("\n");
  const get = (page, sel, props) => page.locator(sel).first().evaluate((n, p) => { const s = getComputedStyle(n); return Object.fromEntries(p.map(k => [k, s[k]])); }, props);
  try {
    for (const width of [360, 1280]) for (const theme of ["light", "dark"]) {
      const page = await browser.newPage({viewport:{width, height:900}});
      await page.emulateMedia({colorScheme:theme});
      await page.setContent(fixture(css), {waitUntil:"load"});
      await page.evaluate(th => { document.documentElement.dataset.theme = th; }, theme);
      await page.waitForTimeout(20);
      const light = theme === "light";
      assert.equal((await get(page, "body", ["fontSize"])).fontSize, "16px", `${theme}/${width}: Grundschrift`);
      assert.equal((await get(page, ".brand", ["fontSize"])).fontSize, width === 360 ? "0px" : "17px", `${theme}/${width}: Marke`);
      assert.deepEqual(await get(page, ".btn.pri", ["backgroundColor", "color"]), {backgroundColor:"rgb(232, 115, 28)", color:"rgb(255, 255, 255)"}, `${theme}/${width}: Primärknopf`);
      assert.equal((await get(page, ".gw-goal.done .gw-goal-bar i", ["backgroundColor"])).backgroundColor, "rgb(63, 143, 95)", `${theme}/${width}: Ziel erledigt`);
      assert.equal((await get(page, ".set-st.ok .set-dot", ["backgroundColor"])).backgroundColor, "rgb(30, 142, 62)", `${theme}/${width}: Status ok`);
      assert.equal((await get(page, ".set-st.warn .set-dot", ["backgroundColor"])).backgroundColor,
        light ? "rgb(160, 106, 0)" : "rgb(224, 161, 0)", `${theme}/${width}: Status warn (#1493: im Hellen dunkler)`);
      assert.equal((await get(page, ".set-st.err .set-dot", ["backgroundColor"])).backgroundColor,
        light ? "rgb(198, 40, 40)" : "rgb(255, 156, 156)", `${theme}/${width}: Status err (#1493: im Dunkeln heller)`);
      assert.equal((await get(page, ".kistatus[data-state=err] .kistatus-lamp", ["backgroundColor"])).backgroundColor,
        light ? "rgb(198, 40, 40)" : "rgb(255, 156, 156)", `${theme}/${width}: Kopfstatus err (#1493)`);
      assert.equal((await get(page, ".gw-sn-item.cur", ["backgroundColor"])).backgroundColor, light ? "rgb(253, 240, 228)" : "rgb(58, 42, 29)", `${theme}/${width}: aktuelle Kapitelzeile`);
      assert.equal((await get(page, ".gw-sn-subitem.warn .gw-sn-subt", ["color"])).color, "rgb(183, 121, 31)", `${theme}/${width}: Warnzeile`);
      assert.equal((await get(page, ".gw-figchat-lamp[data-state=ok]", ["backgroundColor"])).backgroundColor, "rgb(15, 138, 67)", `${theme}/${width}: Figurenchat ok`);
      assert.equal((await get(page, ".gw-figchat-lamp[data-state=err]", ["backgroundColor"])).backgroundColor,
        light ? "rgb(196, 61, 61)" : "rgb(255, 168, 168)", `${theme}/${width}: Figurenchat err (#1493)`);
      assert.equal((await get(page, ".CodeMirror", ["backgroundColor", "color"])).backgroundColor, light ? "rgb(255, 255, 255)" : "rgb(38, 38, 36)", `${theme}/${width}: Editorfläche`);
      assert.equal((await get(page, ".CodeMirror-selected", ["backgroundColor"])).backgroundColor, light ? "rgb(253, 240, 228)" : "rgb(58, 42, 29)", `${theme}/${width}: Editor-Auswahl`);
      assert.deepEqual(await get(page, ".cm-gw-marker", ["backgroundColor", "color"]), light ? {backgroundColor:"rgb(255, 247, 224)", color:"rgb(138, 90, 0)"} : {backgroundColor:"rgb(51, 41, 15)", color:"rgb(240, 197, 107)"}, `${theme}/${width}: Markierung`);
      assert.equal((await get(page, ".gw-md-tool", ["backgroundColor"])).backgroundColor, light ? "rgb(253, 240, 228)" : "rgb(58, 42, 29)", `${theme}/${width}: Werkzeug gedrückt`);
      assert.match((await get(page, ".ki-modal-box", ["boxShadow"])).boxShadow, /rgba\(0, 0, 0, 0\.25\)/, `${theme}/${width}: Modal-Schatten`);
      await page.evaluate(() => document.querySelector("#focus-target").focus());
      await page.keyboard.press("Shift+Tab"); await page.keyboard.press("Tab");
      assert.deepEqual(await page.evaluate(() => { const n = document.activeElement, s = getComputedStyle(n); return {id:n.id, outlineColor:s.outlineColor, outlineWidth:s.outlineWidth}; }), {id:"focus-target", outlineColor:"rgb(232, 115, 28)", outlineWidth:"2px"}, `${theme}/${width}: Fokus`);
      await page.close();
    }
  } finally { await browser.close(); }
});

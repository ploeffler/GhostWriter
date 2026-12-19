// Wirkungsprüfung „Kapiteltitel bricht nicht zeichenweise um“ (#1429), echter Browser: GW_TEST_PLAYWRIGHT, GW_TEST_BROWSER wie bei abstand-fensterrand-browser.cjs.
// Setzt die Kapitelzeile der Vorlage (vendor/gw-lite.js) in die gebaute index.html und misst den Titel bei Spaltenbreiten 200, 250 und 400 px.
"use strict";
const path = require("node:path"), fs = require("node:fs");
const {chromium} = require("./browser-start.cjs");   // gemeinsamer Start samt Überspringen (#1623)
const lite = fs.readFileSync(path.join(__dirname, "..", "vendor", "gw-lite.js"), "utf8");
const row = /<button[^>]*class=\\"gw-ch gw-card\\"[^>]*>[\s\S]*?<\/button>/.exec(lite);
if (!row) throw Error("Kapitelzeile nicht in gw-lite.js gefunden");
const html = JSON.parse('"' + row[0].replace(/"/g, '\\"').replace(/\\\\"/g, '\\"').replace(/\\"/g, '"').replace(/"/g, '\\"') + '"');
(async () => {
  const browser = await chromium.launch({executablePath:process.env.GW_TEST_BROWSER || undefined, headless:true, args:["--no-sandbox"]});
  try {
    for (const col of [200, 250, 400]){
      const page = await browser.newPage({viewport:{width:1900, height:900}});
      await page.route(/^https?:/, route => route.abort());
      await page.goto("file://" + path.join(__dirname, "..", "index.html"));
      const r = await page.evaluate(([markup, col]) => {
        const st = document.createElement("style"); st.textContent = ".gw-r{display:flex;align-items:center;gap:12px;flex-wrap:wrap;min-width:0}.gw-ch{display:flex;align-items:center;gap:12px;padding:10px 12px;border:.5px solid;width:100%;text-align:left;font:inherit}.gw-flag{display:inline-block}"; document.head.appendChild(st);
        const box = document.createElement("div"); box.style.cssText = "width:" + col + "px"; document.body.appendChild(box);
        box.innerHTML = markup.replace(/\{\{CHAPTER_NUMBER\}\}/g, "7").replace(/\{\{CHAPTER_TITLE\}\}/g, "Herunterladen Ariovist").replace(/\{\{[A-Z_]+\}\}/g, "abgeschlossen").replace(/\{\{t:[^}]*\}\}/g, "x");
        const title = box.querySelector(".gw-r").children[1], rect = title.getBoundingClientRect(), lh = parseFloat(getComputedStyle(title).lineHeight) || 20;
        const root = getComputedStyle(document.documentElement);
        return {width:rect.width, lines:Math.round(rect.height / lh), chars:title.textContent.length,
          grow:root.getPropertyValue("--gw-chapter-title-grow").trim(), min:root.getPropertyValue("--gw-chapter-title-min").trim()};
      }, [html, col]);
      const ch8 = 8 * 7; // 8 Zeichen bei 14 px, grob
      if (r.width < ch8) throw Error(col + " px: Titel nur " + r.width + " px breit (zeichenweise Umbruch)");
      if (r.lines > 3) throw Error(col + " px: Titel läuft über " + r.lines + " Zeilen");
      if (r.grow !== "12ch" || r.min !== "8ch") throw Error(col + " px: Kapitel-Tokens " + r.grow + "/" + r.min + " statt 12ch/8ch");
      await page.close();
    }
    console.log("PASS: Kapiteltitel bleibt lesbar bei 200, 250 und 400 px Spaltenbreite");
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });

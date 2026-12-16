// Wirkungsprüfung „Abstand zum Fensterrand“ (#1426), echter Browser: GW_TEST_PLAYWRIGHT=/pfad/zu/playwright(-core), GW_TEST_BROWSER=/pfad/zu/chrome (optional).
// Misst den sichtbaren Abstand zwischen Fensterrand und Inhaltsblock .one in der gebauten index.html bei 1400, 1900 und 2560 px.
"use strict";
const path = require("node:path");
const {chromium} = require(process.env.GW_TEST_PLAYWRIGHT || "playwright-core");
(async () => {
  const browser = await chromium.launch({executablePath:process.env.GW_TEST_BROWSER || undefined, headless:true, args:["--no-sandbox"]});
  try {
    for (const width of [1400, 1900, 2560]){
      for (const margin of [15, 77, 240]){
        const page = await browser.newPage({viewport:{width, height:900}});
        await page.route(/^https?:/, route => route.abort());
        await page.goto("file://" + path.join(__dirname, "..", "index.html"));
        const r = await page.evaluate(m => {
          const app = document.getElementById("app");
          app.innerHTML = '<div class="one"><p id="t">Text</p></div>';
          document.documentElement.style.setProperty("--gw-margin", m + "px");
          const one = app.firstElementChild.getBoundingClientRect(), t = document.getElementById("t").getBoundingClientRect();
          return {left:t.left, right:window.innerWidth - document.documentElement.clientWidth + (document.documentElement.clientWidth - t.right), one:one.left};
        }, margin);
        if (Math.abs(r.left - margin) > 1) throw Error(width + " px, Einstellung " + margin + " px: sichtbarer Abstand links " + r.left);
        if (Math.abs(r.right - margin) > 1) throw Error(width + " px, Einstellung " + margin + " px: sichtbarer Abstand rechts " + r.right);
        await page.close();
      }
    }
    console.log("PASS: sichtbarer Abstand = Einstellung bei 1400, 1900 und 2560 px (15, 77, 240 px)");
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });

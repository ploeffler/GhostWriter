// Wirkungsprüfung „Abstand zum Fensterrand“ (#1426), echter Browser: GW_TEST_PLAYWRIGHT=/pfad/zu/playwright(-core), GW_TEST_BROWSER=/pfad/zu/chrome (optional).
// Misst den sichtbaren Abstand zwischen Fensterrand und Inhalt in Buch-, Kapitel-, Abschnitts-, Figuren- und
// Einstellungsansicht bei 1400, 1920 und 2560 px mit Einstellung 15 und 240 px.
"use strict";
const path = require("node:path");
const {chromium} = require("./browser-start.cjs");   // gemeinsamer Start samt Überspringen (#1623)
// Buch, Kapitel und Abschnitt nutzen .desk (Inhalt und Chat), Figuren und Einstellungen .one.
const VIEWS = [
  ["Buch", '<div class="desk"><div><p id="t">Text</p></div><div>Chat</div></div>'],
  ["Kapitel", '<div class="desk"><div><p id="t">Text</p></div><div>Chat</div></div>'],
  ["Abschnitt", '<div class="desk"><div id="gw-abschnitt" class="gw-wide"><div class="gw-sec-head"><p id="t">Text</p></div><div class="gw-secnav">Navigation</div><div class="gw-lockable"><div class="gw-col gw-col-main">Text</div><div class="gw-sep"></div><div class="gw-col gw-col-side">Seite</div></div></div><div>Chat</div></div>'],   // gw-sec-head setzt abschnitt-breit-web.js (#1501)
  ["Figuren", '<div class="one"><p id="t">Text</p></div>'],
  ["Einstellungen", '<div class="one"><p id="t">Text</p></div>'],
];
(async () => {
  const browser = await chromium.launch({executablePath:process.env.GW_TEST_BROWSER || undefined, headless:true, args:["--no-sandbox"]});
  try {
    for (const width of [1400, 1920, 2560]){
      for (const margin of [15, 240]){
        for (const [view, html] of VIEWS){
          const page = await browser.newPage({viewport:{width, height:900}});
          await page.route(/^https?:/, route => route.abort());
          await page.goto("file://" + path.join(__dirname, "..", "index.html"));
          const r = await page.evaluate(({html, m}) => {
            const app = document.getElementById("app");
            app.innerHTML = html;
            document.documentElement.style.setProperty("--gw-margin", m + "px");
            const root = app.firstElementChild, box = root.getBoundingClientRect(), cs = getComputedStyle(root);
            // Seit #1501 steht der Titelblock in der Textspalte; gemessen wird der äußerste sichtbare Rand im Block.
            const cw = document.documentElement.clientWidth;
            const boxes = [...root.querySelectorAll("*")].filter(e => { const s2 = getComputedStyle(e); return e.getClientRects().length && s2.display !== "contents" && s2.position !== "fixed" && s2.position !== "absolute"; }).map(e => e.getBoundingClientRect()).filter(b => b.width > 0);
            return {left:box.left + parseFloat(cs.paddingLeft), right:cw - (box.right - parseFloat(cs.paddingRight)),
              text:Math.min(...boxes.map(b => b.left)), lastRight:cw - Math.max(...boxes.map(b => b.right))};
          }, {html, m:margin});
          const near = (label, got) => { if (Math.abs(got - margin) > 1) throw Error(width + " px, Einstellung " + margin + " px, " + view + ": " + label + " " + got + " px"); };
          near("Abstand links", r.left);
          near("Abstand rechts", r.right);
          near("Text links", r.text);
          near("letzte Spalte rechts", r.lastRight);
          await page.close();
        }
      }
    }
    // #1445: Tokens bilden die bisherigen Werte 1:1 ab. Stichproben bei 390, 1100 und 1600 px.
    for (const width of [390, 1100, 1600]){
      const page = await browser.newPage({viewport:{width, height:900}});
      await page.route(/^https?:/, route => route.abort());
      await page.goto("file://" + path.join(__dirname, "..", "index.html"));
      const r = await page.evaluate(() => {
        const app = document.getElementById("app");
        app.innerHTML = '<div class="one"><p id="t">Text</p><div class="kistatus" id="ki"><span class="kistatus-text">KI</span></div><div class="gw-bw-sec" id="bw">Kapitel</div></div>';
        document.documentElement.style.setProperty("--gw-margin", "15px");
        const main = getComputedStyle(app), one = getComputedStyle(app.firstElementChild);
        const ki = getComputedStyle(document.getElementById("ki")), bw = getComputedStyle(document.getElementById("bw"));
        const root = getComputedStyle(document.documentElement), vars = {};
        ["--space-0", "--space-4", "--space-6", "--space-8", "--space-10", "--space-12", "--space-16", "--space-24", "--font-11", "--font-12", "--font-13", "--font-14", "--gw-chapter-title-grow", "--gw-chapter-title-min"].forEach(k => { vars[k] = root.getPropertyValue(k).trim(); });
        return {main:main.paddingLeft + "/" + main.paddingRight, one:one.paddingLeft + "/" + one.paddingRight,
          ki:[ki.gap, ki.paddingTop, ki.paddingRight, ki.fontSize], bw:[bw.gap, bw.paddingTop, bw.paddingRight, bw.fontSize], vars};
      });
      const pad = width <= 700 ? ["6px", "8px"] : ["5px", "8px"];
      const eq = (label, got, want) => { if (got !== want) throw Error(width + " px " + label + ": " + got + " statt " + want); };
      eq("main Rand", r.main, "0px/0px");
      eq("one Rand", r.one, "15px/15px");
      eq("KI-Zeile gap", r.ki[0], "6px"); eq("KI-Zeile padding oben", r.ki[1], pad[0]); eq("KI-Zeile padding rechts", r.ki[2], pad[1]); eq("KI-Zeile Schrift", r.ki[3], "11px");
      eq("Kapitelzeile gap", r.bw[0], "6px"); eq("Kapitelzeile padding oben", r.bw[1], "4px"); eq("Kapitelzeile padding rechts", r.bw[2], "6px"); eq("Kapitelzeile Schrift", r.bw[3], "13px");
      eq("Token --space-0", r.vars["--space-0"], "0px"); eq("Token --space-4", r.vars["--space-4"], "4px");
      eq("Token --space-6", r.vars["--space-6"], "6px"); eq("Token --space-8", r.vars["--space-8"], "8px"); eq("Token --space-10", r.vars["--space-10"], "10px"); eq("Token --space-12", r.vars["--space-12"], "12px");
      eq("Token --space-16", r.vars["--space-16"], "16px"); eq("Token --space-24", r.vars["--space-24"], "24px");
      eq("Token --font-11", r.vars["--font-11"], "11px"); eq("Token --font-12", r.vars["--font-12"], "12px"); eq("Token --font-13", r.vars["--font-13"], "13px"); eq("Token --font-14", r.vars["--font-14"], "14px");
      eq("Token Kapitelwachstum", r.vars["--gw-chapter-title-grow"], "12ch"); eq("Token Kapitelminimum", r.vars["--gw-chapter-title-min"], "8ch");
      await page.close();
    }
    console.log("PASS: Abstand = Einstellung in Buch, Kapitel, Abschnitt, Figuren und Einstellungen bei 1400, 1920 und 2560 px (15, 240 px); Tokens 1:1 bei 390, 1100 und 1600 px");
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });

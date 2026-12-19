// Buchtitel der Buchübersicht (#1573, Q390), echter Browser: GW_TEST_PLAYWRIGHT=/pfad/zu/playwright(-core),
// GW_TEST_BROWSER=/pfad/zu/chrome (optional). Der Titel läuft über die Schriftskala (--font-30 mit 30 px als
// Ersatz); ohne das Token in der App gilt 30 px. Geprüft wird bei 1920, 1400 und 390 px: 30 px, ein kurzer
// Titel bleibt einzeilig, ein langer bricht um statt aus seiner Spalte zu laufen, und die Knopfleiste steht
// bei langem Titel genauso weit rechts wie bei kurzem – der Titel schiebt sie nicht weg.
"use strict";
const path = require("node:path");
const {chromium} = require("./browser-start.cjs");   // gemeinsamer Start samt Überspringen (#1623)
const KURZ = "Wie alles begann";
const LANG = "Ein sehr langer Buchtitel, der zeigt, wie die Kopfzeile der Buchübersicht mit viel Text umgeht";
const ZEILE = 1.3 * 30;

(async () => {
  const browser = await chromium.launch({executablePath: process.env.GW_TEST_BROWSER || undefined, headless: true, args: ["--no-sandbox"]});
  const fehler = [];
  const pruefe = (ok, text) => { if (!ok) fehler.push(text); };
  try {
    for (const width of [1920, 1400, 390]) {
      const masse = {};
      for (const [name, title] of [["kurz", KURZ], ["lang", LANG]]) {
        const page = await browser.newPage({viewport: {width, height: 900}});
        await page.route(/^https?:/, route => route.abort());
        await page.goto("file://" + path.join(__dirname, "buchtitel-flow.html") + "?title=" + encodeURIComponent(title));
        await page.waitForFunction(() => document.getElementById("result").textContent === "Fertig");
        const r = await page.evaluate(() => {
          const t = document.querySelector('#gw [style*="line-height:1.3"]');
          if (!t) return {fehlt: true};
          const b = t.getBoundingClientRect(), cs = getComputedStyle(t);
          const zeile = t.parentElement.parentElement;
          const knopf = zeile.lastElementChild.getBoundingClientRect();
          return {
            schrift: cs.fontSize, hoehe: Math.round(b.height),
            umbruch: cs.overflowWrap, laeuftUeber: t.scrollWidth > t.clientWidth + 1,
            knopfRechts: Math.round(knopf.right), zeileRechts: Math.round(zeile.getBoundingClientRect().right),
          };
        });
        await page.close();
        const wo = `${width}px/${name}`;
        if (r.fehlt) { pruefe(false, `${wo}: Buchtitel nicht gefunden`); continue; }
        masse[name] = r;
        pruefe(r.schrift === "30px", `${wo}: Titel ist ${r.schrift} statt 30px`);
        pruefe(r.umbruch === "anywhere", `${wo}: Umbruchregel fehlt (${r.umbruch})`);
        pruefe(!r.laeuftUeber, `${wo}: Titel läuft aus seiner Spalte`);
        pruefe(r.knopfRechts >= r.zeileRechts - 1, `${wo}: Knopfleiste endet bei ${r.knopfRechts}, Zeile bei ${r.zeileRechts}`);
        if (name === "kurz" && width >= 1400) pruefe(r.hoehe <= ZEILE + 2, `${wo}: kurzer Titel steht in ${r.hoehe}px statt einer Zeile`);
        if (name === "lang" && width === 390) pruefe(r.hoehe > ZEILE + 2, `${wo}: langer Titel bricht nicht um (${r.hoehe}px)`);
      }
      if (masse.kurz && masse.lang) {
        pruefe(masse.kurz.knopfRechts === masse.lang.knopfRechts,
          `${width}px: langer Titel schiebt die Knopfleiste (${masse.kurz.knopfRechts} → ${masse.lang.knopfRechts})`);
      }
    }
  } finally {
    await browser.close();
  }
  if (fehler.length) {
    console.log("FAIL:\n- " + fehler.join("\n- "));
    process.exit(1);
  }
  console.log("PASS: Buchtitel 30px, kurzer Titel einzeilig, langer bricht um und lässt die Knopfleiste rechts stehen (1920, 1400, 390 px)");
})();

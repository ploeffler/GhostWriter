// Kopfzeile rechtsbündig (#1572, Q386), echter Browser: GW_TEST_PLAYWRIGHT=/pfad/zu/playwright(-core),
// GW_TEST_BROWSER=/pfad/zu/chrome (optional). Prüft bei 1920, 1400, 700, 390 und 360 px, dass Merken,
// Sprachnotizen, Modell, Läufe, Bevollmächtigungen, Konto und Einstellungen rechts stehen, dass die
// Gruppe in der Reihenfolge des Issues läuft, einzeilig bleibt und nichts über den Rand ragt. Zwischen
// 761 und etwa 1000 px rückt die Gruppe als Ganzes in die zweite Zeile (langer KI-Status), bleibt aber rechts.
"use strict";
const path = require("node:path");
const {chromium} = require("./browser-start.cjs");   // gemeinsamer Start samt Überspringen (#1623)
const RIGHT = ["memBtn", "micbtn", "modelbtn", "runsbtn", "delegbtn", "accbtn", "gear"];
(async () => {
  const browser = await chromium.launch({executablePath: process.env.GW_TEST_BROWSER || undefined, headless: true, args: ["--no-sandbox"]});
  try {
    for (const width of [1920, 1400, 700, 390, 360]) {
      const page = await browser.newPage({viewport: {width, height: 900}});
      await page.route(/^https?:/, route => route.abort());
      await page.goto("file://" + path.join(__dirname, "..", "index.html"));
      const r = await page.evaluate(right => {
        const box = id => { const b = document.getElementById(id).getBoundingClientRect(); return {left: b.left, right: b.right, top: b.top, width: b.width, height: b.height}; };
        const before = {acc: document.getElementById("accbtn").hidden, deleg: document.getElementById("delegbtn").hidden};
        // Konto und Bevollmächtigungen erscheinen erst mit Verbindung; für die Messung sind sie sichtbar.
        document.getElementById("accbtn").hidden = false;
        document.getElementById("delegbtn").hidden = false;
        document.getElementById("accbtn").innerHTML = '<i class="ti ti-user"></i> <span style="font-size:13px">Peter</span>';
        const header = document.querySelector("header"), cs = getComputedStyle(header);
        const hb = header.getBoundingClientRect();
        const heights = [...header.children].map(e => e.getBoundingClientRect()).filter(b => b.width > 0 && b.height > 0).map(b => b.height);
        return {
          inner: document.documentElement.clientWidth, scroll: document.documentElement.scrollWidth,
          padRight: parseFloat(cs.paddingRight), before,
          header: {height: hb.height, padTop: parseFloat(cs.paddingTop), padBottom: parseFloat(cs.paddingBottom), tallest: Math.max(...heights)},
          right: right.map(id => ({id, ...box(id)})),
          left: ["home", "vers", "ohquota", "kistatus"].map(id => ({id, ...box(id)})),
        };
      }, RIGHT);
      const fail = text => { throw Error(width + " px: " + text); };
      if (!r.before.acc || !r.before.deleg) fail("Konto und Bevollmächtigungen sind ohne Verbindung sichtbar");
      if (r.scroll > r.inner + 1) fail("waagrechter Überlauf " + r.scroll + " > " + r.inner);
      const last = r.right[r.right.length - 1];
      if (Math.abs((r.inner - last.right) - r.padRight) > 1) fail("letzter Knopf endet bei " + (r.inner - last.right) + " px statt " + r.padRight);
      for (let i = 1; i < r.right.length; i++){
        const a = r.right[i - 1], b = r.right[i];
        if (b.left < a.right - 0.5) fail("Reihenfolge " + a.id + "/" + b.id + ": " + b.left + " < " + a.right);
      }
      const kistatus = r.left[r.left.length - 1];
      if (r.right[0].left <= kistatus.right) fail("Merken steht nicht rechts vom KI-Status (" + r.right[0].left + " ≤ " + kistatus.right + ")");
      for (const b of r.right){
        if (b.left < 0 || b.right > r.inner + 1) fail(b.id + " ragt aus dem Fenster (" + b.left + "…" + b.right + ")");
        if (!b.width || !b.height) fail(b.id + " hat keine Fläche");
      }
      // Einzeilig: die Kopfzeile ist nicht höher als eine Zeile (Rand oben und unten plus höchstes Kind).
      const one = r.header.padTop + r.header.padBottom + r.header.tallest;
      if (r.header.height > one + 2) fail("die Kopfzeile bricht um: " + r.header.height + " px statt " + one);
      const tops = new Set(r.right.filter(b => b.width > 0).map(b => Math.round(b.top)));
      if (tops.size !== 1) fail("die Symbolgruppe bricht um: " + [...tops].join(", "));
      await page.close();
    }
    console.log("PASS: Merken, Sprachnotizen, Modell, Läufe, Bevollmächtigungen, Konto und Einstellungen stehen rechts in dieser Reihenfolge, einzeilig und ohne Überlauf bei 1920, 1400, 700, 390 und 360 px");
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });

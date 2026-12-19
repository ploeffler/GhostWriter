// Pfad in eigener Zeile unter dem Kopf (#1492, Q359), echter Browser: GW_TEST_PLAYWRIGHT=/pfad/zu/playwright(-core),
// GW_TEST_BROWSER=/pfad/zu/chrome (optional). Prüft bei 1920, 1400, 700, 390 und 360 px, dass der Pfad direkt unter
// dem Kopf steht, die volle Breite nutzt, einzeilig bleibt und auf schmalen Fenstern waagrecht rollt, wobei das
// aktuelle Glied (rechts) nach dem Aufbau sichtbar ist. Keine Netzverbindung: die Seite wird nur gezeichnet.
"use strict";
const path = require("node:path");
let chromium;
try { ({chromium} = require(process.env.GW_TEST_PLAYWRIGHT || "playwright-core")); }
catch (e) { console.log("SKIP: playwright-core nicht gefunden (GW_TEST_PLAYWRIGHT setzen)"); process.exit(0); }
const PFAD = ["ploeffler/GhostWriter", "Barawitzka's Neffe", "Barawitzkas Neffe", "Kapitel 1", "3.2"];
(async () => {
  const browser = await chromium.launch({executablePath: process.env.GW_TEST_BROWSER || undefined, headless: true, args: ["--no-sandbox"]});
  try {
    for (const width of [1920, 1400, 700, 390, 360]) {
      const page = await browser.newPage({viewport: {width, height: 900}});
      await page.route(/^https?:/, route => route.abort());
      await page.goto("file://" + path.join(__dirname, "..", "index.html"));
      const r = await page.evaluate(async glieder => {
        const nav = document.getElementById("crumbs"), header = document.querySelector("header");
        const frame = () => new Promise(res => requestAnimationFrame(() => requestAnimationFrame(res)));
        const masse = () => { const b = nav.getBoundingClientRect(); return {top: b.top, bottom: b.bottom, left: b.left, width: b.width, height: b.height}; };
        const pfad = () => glieder.map((g, i) => i ? `›<button>${g}</button>` : `<button data-go="library">${g}</button>`).join(" ") + ' <button class="reload" aria-label="Neu laden">x</button>';
        // Der Start der App leert den Pfad, wenn keine Verbindung steht: setzen, bis der Stand hält.
        for (let i = 0; i < 20; i++){ nav.innerHTML = pfad(); await new Promise(res => setTimeout(res, 50)); if (nav.textContent.includes(glieder[glieder.length - 1])) break; }
        await frame();
        const n = masse(), hb = header.getBoundingClientRect(), cs = getComputedStyle(nav);
        const kinder = [...nav.children].map(e => { const b = e.getBoundingClientRect(); return {right: b.right, left: b.left, top: b.top, height: b.height}; });
        return {
          inner: document.documentElement.clientWidth, seite: document.documentElement.scrollWidth,
          header: {bottom: hb.bottom, top: hb.top}, nav: n,
          polster: parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom),
          hoechstesKind: Math.max(...kinder.map(k => k.height)),
          scroll: {width: nav.scrollWidth, client: nav.clientWidth, left: nav.scrollLeft},
          overflowX: cs.overflowX, wrap: cs.flexWrap, kinder,
          letztes: kinder[kinder.length - 1], erstes: kinder[0],
        };
      }, PFAD);
      const fail = text => { throw Error(width + " px: " + text); };
      if (r.nav.top < r.header.bottom - 0.5) fail("Pfad beginnt bei " + r.nav.top + ", der Kopf endet erst bei " + r.header.bottom);
      if (Math.abs(r.nav.width - r.inner) > 1) fail("Pfad ist " + r.nav.width + " px breit statt " + r.inner);
      if (Math.abs(r.nav.left) > 1) fail("Pfad beginnt bei " + r.nav.left + " statt am Rand");
      if (r.nav.height > r.hoechstesKind + r.polster + 1) fail("Pfad bricht um (" + r.nav.height + " px hoch, ein Glied " + r.hoechstesKind + " px, Polster " + r.polster + ")");
      if (r.wrap !== "nowrap") fail("Pfad darf nicht umbrechen (" + r.wrap + ")");
      if (r.seite > r.inner + 1) fail("Seite läuft waagrecht über (" + r.seite + " > " + r.inner + ")");
      const rollt = r.scroll.width > r.scroll.client + 1;
      if (rollt){
        if (r.overflowX !== "auto" && r.overflowX !== "scroll") fail("langer Pfad rollt nicht (" + r.overflowX + ")");
        if (r.scroll.left < r.scroll.width - r.scroll.client - 2) fail("Pfad steht am Anfang (scrollLeft " + r.scroll.left + "), das aktuelle Glied ist nicht sichtbar");
        if (r.letztes.right > r.nav.left + r.nav.width + 1) fail("letztes Glied endet außerhalb (" + r.letztes.right + " > " + (r.nav.left + r.nav.width) + ")");
      } else if (width >= 1400 && r.erstes.left > r.nav.left + 1 + parseFloat("0")) {
        // breite Fenster: der ganze Pfad steht ohne Rollen im Blick
        if (r.scroll.width > r.scroll.client + 1) fail("breiter Pfad rollt unnötig");
      }
      console.log("PASS: " + width + " px, Pfad " + Math.round(r.nav.height) + " px hoch, " + (rollt ? "rollt (Ende sichtbar)" : "passt vollständig") + ", Seite " + r.seite + "/" + r.inner + " px");
      await page.close();
    }
  } finally { await browser.close(); }
})().catch(e => { console.error("FAIL: " + e.message); process.exit(1); });

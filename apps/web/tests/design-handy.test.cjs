// Design am Handy und am Rechner (#1033): Die Einstellungszeile aus design-auswahl-web.js in den echten Stilen
// bei 360 und 1280 px – kein Querrand, bedienbare Ziele, lesbare Texte; Wechsel wirkt sofort, Wiederherstellen
// führt zum Standard, und nach einem Neustart steht die Wahl wieder.
// Aufruf: node apps/web/tests/design-handy.test.cjs
// Mit Browser: GW_TEST_PLAYWRIGHT=/tmp/pw/node_modules/playwright-core GW_TEST_BROWSER=/usr/bin/chromium node apps/web/tests/design-handy.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), http = require("node:http"), path = require("node:path"), test = require("node:test");
const root = path.join(__dirname, ".."), shared = path.join(root, "..", "shared");
const read = f => fs.readFileSync(path.join(root, f), "utf8");
const appCss = fs.readFileSync(path.join(shared, "app.css"), "utf8");
const TEILE = ["web.css","kopfzeile.css","lampen.css","konten.css","einstellungen.css","regal.css","abschnitt.css","kapitel.css","buch.css","figuren.css","laeufe.css","dialoge.css","spaltengeruest.css","kapitel-tags.css","figur-kopf.css","figur-breit.css","beziehungen.css","figuren-chips.css","buch-chronologie.css","sandbox-wach.css","gespraeche-aufraeumen.css","fortschritt.css","design-varianten.css"];
const css = [appCss, ...TEILE.map(read)].join("\n");
const modul = read("design-auswahl-web.js");

const rgb = s => { const m = String(s).match(/rgba?\(([^)]+)\)/); assert.ok(m, "keine Farbe: " + s); return m[1].split(",").slice(0,3).map(x => Number(x.trim()) / 255); };
const lum = s => { const [r,g,b] = rgb(s).map(c => c <= .03928 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4); return .2126*r + .7152*g + .0722*b; };
const ratio = (a,b) => { const [x,y] = [lum(a), lum(b)].sort((p,q) => q - p); return (x + .05) / (y + .05); };

const FLAECHE = {
  standard:{light:"rgb(255, 255, 255)", dark:"rgb(38, 38, 36)"},
  papier:{light:"rgb(251, 247, 238)", dark:"rgb(38, 33, 27)"},
  kontrast:{light:"rgb(255, 255, 255)", dark:"rgb(0, 0, 0)"},
  ozean:{light:"rgb(255, 255, 255)", dark:"rgb(19, 38, 45)"}
};
const seite = `<!doctype html><html lang="de"><head><meta charset="utf-8"><style>${css}</style></head>
<body><div class="one" id="app"></div></body></html>`;

// Eigene Herkunft statt about:blank: nur dort gibt es localStorage wie in der App.
function dienen(){
  const server = http.createServer((req, res) => {
    if (String(req.url || "/").split("?")[0] !== "/"){ res.writeHead(404); res.end(); return; }
    res.writeHead(200, {"content-type":"text/html; charset=utf-8"}); res.end(seite);
  });
  return new Promise(ok => server.listen(0, "127.0.0.1", () => ok(server)));
}

async function karte(page, design, theme){
  await page.evaluate(({src, d, t}) => {
    window.store = {get:k => localStorage.getItem(k), set:(k, v) => localStorage.setItem(k, String(v))};
    window.S = {owner:"lib", repo:"buch", login:"peter"};
    window.accActiveId = () => 1;
    window.accActive = () => ({login:"peter", user_id:1});
    window.esc = s => String(s);
    window.GW_PORTS = window.GW_PORTS || {};
    eval(src);
    gwDesignStart();
    gwDesignSetTheme(t);
    gwDesignSetLocal(d);
    document.getElementById("app").innerHTML = gwDesignEinstellungHtml();
  }, {src: modul, d:design, t:theme});
  await page.waitForTimeout(20);
}

async function masse(page){
  return page.evaluate(() => {
    const karte = document.querySelector('[data-gw-design-einstellung="1"]');
    const knopf = document.querySelector('[data-act="gw-design-profile"]');
    const auswahl = document.querySelector('[data-act="gw-design"]');
    const text = karte.querySelector("p");
    return {
      rechts: document.documentElement.scrollWidth, breite: document.documentElement.clientWidth,
      auswahlHoehe: auswahl.getBoundingClientRect().height, knopfHoehe: knopf.getBoundingClientRect().height,
      knopfRechts: knopf.getBoundingClientRect().right, knopfBreite: knopf.getBoundingClientRect().width,
      textFarbe: getComputedStyle(text).color, kartenGrund: getComputedStyle(karte).backgroundColor,
      auswahlGrund: getComputedStyle(auswahl).backgroundColor, auswahlFarbe: getComputedStyle(auswahl).color, auswahlSchrift: getComputedStyle(auswahl).fontSize,
      titel: karte.querySelector("b").textContent, stand: document.getElementById("gw-design-state").textContent,
      gewaehlt: auswahl.value, helligkeit: document.querySelector('[data-act="gw-design-theme"]').value,
      wiederherstellen: document.querySelector('[data-act="gw-design-reset"]').disabled,
    };
  });
}

test("Design wählen, wiederherstellen und nach Neustart behalten – 360 und 1280 px", async t => {
  let chromium;
  try { ({chromium} = require(process.env.GW_TEST_PLAYWRIGHT || "playwright-core")); }
  catch { return t.skip("playwright-core fehlt; Browsermessung mit GW_TEST_PLAYWRIGHT ausführen"); }
  let browser;
  try { browser = await chromium.launch({executablePath: process.env.GW_TEST_BROWSER || "/usr/bin/chromium", args:["--no-sandbox"]}); }
  catch { return t.skip("Chromium fehlt; Browsermessung mit GW_TEST_BROWSER ausführen"); }
  const server = await dienen();
  const basis = `http://127.0.0.1:${server.address().port}/`;
  try {
    for (const width of [360, 1280]){
      const page = await browser.newPage({viewport:{width, height:900}});
      await page.goto(basis, {waitUntil:"load"});
      await page.evaluate(() => localStorage.clear());

      // Jedes Design in beiden Helligkeiten: Zeile passt, Texte lesbar, Ziele bedienbar.
      for (const design of ["standard","papier","kontrast","ozean"]) for (const theme of ["light","dark"]){
        await page.emulateMedia({colorScheme:theme});
        await page.goto(basis, {waitUntil:"load"});
        await karte(page, design, theme);
        const m = await masse(page);
        assert.ok(m.rechts <= m.breite, `${design}/${theme} @${width}: kein Querrand (${m.rechts} > ${m.breite})`);
        assert.ok(m.knopfRechts <= m.breite, `${design}/${theme} @${width}: Knopf bleibt im Bild`);
        assert.equal(m.titel, "Design");
        assert.equal(m.gewaehlt, design, `${design}/${theme} @${width}: Auswahl zeigt das Design`);
        assert.equal(m.helligkeit, theme, `${design}/${theme} @${width}: Helligkeit getrennt geführt`);
        assert.ok(m.auswahlHoehe >= 24 && m.knopfHoehe >= 24, `${design}/${theme} @${width}: Ziele mindestens 24 px hoch`);
        // Die Auswahlfelder folgen dem Design statt der Vorgabe des Browsers (#1033).
        assert.equal(m.auswahlGrund, FLAECHE[design][theme], `${design}/${theme} @${width}: Auswahlfeld nutzt die Fläche des Designs`);
        assert.equal(m.auswahlSchrift, "14px", `${design}/${theme} @${width}: Auswahlfeld nutzt die Schriftskala`);
        assert.ok(ratio(m.auswahlFarbe, m.auswahlGrund) + 1e-9 >= (design === "kontrast" ? 7 : 4.5), `${design}/${theme} @${width}: Text im Auswahlfeld lesbar`);
        const v = ratio(m.textFarbe, m.kartenGrund);
        assert.ok(v + 1e-9 >= (design === "kontrast" ? 7 : 4.5), `${design}/${theme} @${width}: Text auf der Karte = ${v.toFixed(2)}:1`);
        assert.equal(m.wiederherstellen, false, `${design}/${theme} @${width}: Wiederherstellen bei eigener Wahl möglich`);
      }

      // Wechsel wirkt sofort und bleibt nach dem Neustart; Wiederherstellen führt zum Standard.
      await page.emulateMedia({colorScheme:"light"});
      await page.goto(basis, {waitUntil:"load"});
      await page.evaluate(() => localStorage.clear());
      await karte(page, "standard", "light");
      const wechsel = await page.evaluate(() => {
        const auswahl = document.querySelector('[data-act="gw-design"]');
        auswahl.value = "papier";
        auswahl.dispatchEvent(new Event("change", {bubbles:true}));
        return {attribut: document.documentElement.getAttribute("data-design"), gespeichert: localStorage.getItem("gw.design.last")};
      });
      assert.equal(wechsel.attribut, "papier", `@${width}: Wechsel wirkt sofort`);
      assert.equal(JSON.parse(wechsel.gespeichert).design, "papier", `@${width}: Wahl wird gemerkt`);

      await page.reload({waitUntil:"load"});
      const nachNeustart = await page.evaluate(({src}) => {
        window.store = {get:k => localStorage.getItem(k), set:(k, v) => localStorage.setItem(k, String(v))};
        window.S = {owner:"lib", repo:"buch", login:"peter"};
        window.accActiveId = () => 1;
        window.accActive = () => ({login:"peter", user_id:1});
        window.esc = s => String(s);
        eval(src);
        document.getElementById("app").innerHTML = gwDesignEinstellungHtml();
        return {attribut: gwDesignStart().design, vorab: document.documentElement.getAttribute("data-design")};
      }, {src:modul});
      assert.equal(nachNeustart.attribut, "papier", `@${width}: Neustart behält die Wahl`);

      // Wiederherstellen über den Knopf: eigene Wahl fällt weg, das Buch hat keine Vorgabe, also gilt der Standard.
      const zurück = await page.evaluate(async () => {
        window.defaultBranch = async () => "main";
        window.GW_PORTS = {git:{async getFile(){ return null; }}};
        document.querySelector('[data-act="gw-design-reset"]').click();
        await new Promise(r => setTimeout(r, 60));
        return {attribut: document.documentElement.getAttribute("data-design"), stand: document.getElementById("gw-design-state").textContent,
          wiederherstellen: document.querySelector('[data-act="gw-design-reset"]').disabled, gewaehlt: document.querySelector('[data-act="gw-design"]').value};
      });
      assert.equal(zurück.attribut, null, `@${width}: Wiederherstellen führt zum Standard`);
      assert.equal(zurück.gewaehlt, "standard", `@${width}: Auswahl zeigt wieder Standard`);
      assert.equal(zurück.wiederherstellen, true, `@${width}: Wiederherstellen ist ohne eigene Wahl nicht mehr nötig`);
      assert.match(zurück.stand, /Standard/, `@${width}: Stand nennt Standard`);
      await page.close();
    }
  } finally { await browser.close(); server.close(); }
});

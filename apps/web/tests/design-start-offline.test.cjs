// Design beim Start und offline (#1033): Ohne bekannte Instanz (Konto und Repository) und ohne Netz malt die
// gebaute App die zuletzt gewählte Gestaltung dieses Geräts – ohne Sprung von Standard und ohne Anfrage nach außen.
// Aufruf: node apps/web/tests/design-start-offline.test.cjs
// Mit Browser: GW_TEST_PLAYWRIGHT=/tmp/pw/node_modules/playwright-core GW_TEST_BROWSER=/usr/bin/chromium node apps/web/tests/design-start-offline.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), http = require("node:http"), path = require("node:path"), test = require("node:test");
const web = path.join(__dirname, ".."), shared = path.join(web, "..", "shared");
const typ = f => f.endsWith(".html") ? "text/html" : f.endsWith(".js") ? "text/javascript" : f.endsWith(".css") ? "text/css"
  : f.endsWith(".json") || f.endsWith(".webmanifest") ? "application/json" : f.endsWith(".svg") ? "image/svg+xml" : "application/octet-stream";

function dienen(){
  const server = http.createServer((req, res) => {
    const u = decodeURIComponent(String(req.url || "/").split("?")[0]);
    const file = u.startsWith("/shared/") ? path.join(shared, u.slice("/shared/".length)) : path.join(web, u === "/" ? "index.html" : u);
    if (!file.startsWith(web) && !file.startsWith(shared)){ res.writeHead(403); res.end(); return; }
    fs.readFile(file, (e, d) => {
      if (e){ res.writeHead(404); res.end("nicht gefunden"); return; }
      res.writeHead(200, {"content-type":typ(file)}); res.end(d);
    });
  });
  return new Promise(ok => server.listen(0, "127.0.0.1", () => ok(server)));
}

// Erwartete Fläche je Design und Thema, gemessen aus den Tokensätzen von design-varianten.css.
const FLAECHE = {"":{light:"rgb(250, 249, 245)", dark:"rgb(31, 30, 29)"}, papier:{light:"rgb(244, 239, 228)", dark:"rgb(28, 24, 20)"},
  kontrast:{light:"rgb(255, 255, 255)", dark:"rgb(0, 0, 0)"}, ozean:{light:"rgb(238, 244, 246)", dark:"rgb(12, 26, 31)"}};

test("Start ohne Netz: zuletzt gewählte Gestaltung wird gemalt, ohne Anfrage nach außen", async t => {
  let chromium;
  try { ({chromium} = require(process.env.GW_TEST_PLAYWRIGHT || "playwright-core")); }
  catch { return t.skip("playwright-core fehlt; Browsermessung mit GW_TEST_PLAYWRIGHT ausführen"); }
  let browser;
  try { browser = await chromium.launch({executablePath: process.env.GW_TEST_BROWSER || "/usr/bin/chromium", args:["--no-sandbox"]}); }
  catch { return t.skip("Chromium fehlt; Browsermessung mit GW_TEST_BROWSER ausführen"); }

  const server = await dienen();
  const basis = `http://127.0.0.1:${server.address().port}/index.html`;
  try {
    for (const [design, theme] of [["standard", "light"], ["papier", "dark"], ["ozean", "light"], ["kontrast", "dark"]]){
      const page = await browser.newPage({viewport:{width:360, height:800}});
      const aussen = [];
      // Nur der lokale Server antwortet; GitHub und alles andere ist abgeschaltet (offline).
      await page.route("**/*", route => {
        const u = route.request().url();
        if (u.startsWith("http://127.0.0.1:")) return route.continue();
        aussen.push(u);
        return route.abort();
      });
      await page.addInitScript(({d, th}) => {
        window.__designs = [];
        try {
          if (d) localStorage.setItem("gw.design.last", JSON.stringify({design:d, at:Date.now()}));
          localStorage.setItem("gw.design.theme", th);
        } catch (e) {}
        // Bildweise mitlesen: gemalt wird nur, was vor dem ersten Bild schon stand.
        let n = 0;
        const tup = () => {
          const v = document.documentElement ? document.documentElement.getAttribute("data-design") : "?";
          if (window.__designs[window.__designs.length - 1] !== v) window.__designs.push(v);
          if (++n < 240) requestAnimationFrame(tup);
        };
        requestAnimationFrame(tup);
      }, {d:design === "standard" ? "" : design, th:theme});

      await page.goto(basis, {waitUntil:"domcontentloaded"});
      const früh = await page.evaluate(() => ({design:document.documentElement.getAttribute("data-design"),
        theme:document.documentElement.getAttribute("data-theme"), grund:getComputedStyle(document.body).backgroundColor}));
      assert.equal(früh.design, design === "standard" ? null : design, `${design}/${theme}: Gestaltung schon beim ersten Bild`);
      assert.equal(früh.theme, theme, `${design}/${theme}: Helligkeit schon beim ersten Bild`);
      assert.equal(früh.grund, FLAECHE[design === "standard" ? "" : design][theme], `${design}/${theme}: Seitenfläche beim ersten Bild`);

      await page.waitForTimeout(400);
      const gesehen = await page.evaluate(() => ({designs:window.__designs, design:document.documentElement.getAttribute("data-design"),
        grund:getComputedStyle(document.body).backgroundColor, text:(document.getElementById("app") ? document.getElementById("app").innerText : "").slice(0, 200)}));
      // Kein Sprung: die Gestaltung stand von Anfang an und blieb stehen.
      assert.deepEqual([...new Set(gesehen.designs)], [design === "standard" ? null : design], `${design}/${theme}: kein Sprung der Gestaltung (${gesehen.designs.join(" → ")})`);
      assert.equal(gesehen.design, design === "standard" ? null : design, `${design}/${theme}: Gestaltung bleibt nach dem Start`);
      assert.equal(gesehen.grund, FLAECHE[design === "standard" ? "" : design][theme], `${design}/${theme}: Seitenfläche bleibt`);
      assert.ok(gesehen.text.trim().length > 0, `${design}/${theme}: App rendert offline ihren Einstieg`);
      assert.ok(aussen.length > 0, `${design}/${theme}: Anfragen nach außen wurden abgefangen (${aussen.length})`);
      await page.close();
    }
  } finally { await browser.close(); server.close(); }
});

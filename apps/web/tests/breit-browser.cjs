// Optionaler echter Browsertest der breiten Buchansicht (#1300, #1455) und Abschnittsseite (#756 B1): GW_TEST_PLAYWRIGHT=/pfad/zu/playwright-core, GW_TEST_BROWSER=/pfad/zu/chrome.
// Prüft dieselbe Seite bei 390, 1100, 1399, 1400 und 1600 px; Seite = Argument 2 (Datei-URL).
if (!process.argv[2]) {
  const grund = "Seiten-URL fehlt (Aufruf: python scripts/browser_messen.py)";
  if (process.env.GW_TEST_REQUIRE_BROWSER === "1") { console.error("FEHLT: " + grund); process.exit(1); }
  console.log("SKIP: " + grund); process.exit(0);
}
const {chromium} = require("./browser-start.cjs");   // gemeinsamer Start samt Überspringen (#1623)
(async () => {
  const browser = await chromium.launch({executablePath:process.env.GW_TEST_BROWSER || undefined, headless:true, args:['--no-sandbox']});
  try {
    for (const width of [390, 1100, 1399, 1400, 1600]){
      const page = await browser.newPage({viewport:{width, height:950}});
      await page.route(/^https?:/, route => route.abort()); // nur lokale Dateien, nie GitHub
      await page.goto(process.argv[2]);
      await page.waitForFunction(() => /^(PASS:|FAIL:|ERROR:)/.test(document.getElementById('result')?.textContent || ''), null, {timeout:20000});
      const result = await page.locator('#result').innerText();
      if (!result.startsWith('PASS:')) throw Error(width + ' px: ' + result);
      if (process.argv[3]) await page.screenshot({path:process.argv[3] + '-' + width + '.png', fullPage:true});
      await page.close();
    }
    console.log('PASS: 390, 1100, 1399, 1400, 1600 px');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });

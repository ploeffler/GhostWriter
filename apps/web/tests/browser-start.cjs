// Gemeinsamer Start der Browsermessungen (#1623): fehlt playwright-core, wird die Messung übersprungen – außer
// GW_TEST_REQUIRE_BROWSER=1, dann bricht der Lauf ab. Ohne diesen Schalter sähe „grün“ aus wie „gemessen“.
// Ein fehlender Browser ist kein Überspringen: dann scheitert der Lauf mit der Meldung des Startversuchs.
"use strict";
function laden() {
  try { return require(process.env.GW_TEST_PLAYWRIGHT || "playwright-core"); } catch (e) { return null; }
}

const pw = laden();
if (!pw) {
  const grund = "playwright-core nicht gefunden (GW_TEST_PLAYWRIGHT auf den Pfad setzen)";
  if (process.env.GW_TEST_REQUIRE_BROWSER === "1") { console.error("FEHLT: " + grund); process.exit(1); }
  console.log("SKIP: " + grund);
  process.exit(0);
}

async function start() {
  return pw.chromium.launch({executablePath: process.env.GW_TEST_BROWSER || undefined, headless: true, args: ["--no-sandbox"]});
}

module.exports = {chromium: pw.chromium, start};

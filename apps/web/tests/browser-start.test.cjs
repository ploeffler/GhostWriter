// #1623: Browsermessungen dürfen nicht still als „grün" gelten. Geprüft wird der gemeinsame Start: ohne
// playwright-core wird übersprungen, mit GW_TEST_REQUIRE_BROWSER=1 scheitert der Lauf, und keine Messdatei
// lädt playwright-core an der Hilfe vorbei.
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const {spawnSync} = require("node:child_process");

const HIER = __dirname;
const HILFE = path.join(HIER, "browser-start.cjs");

function lauf(env) {
  return spawnSync(process.execPath, ["-e", 'require(' + JSON.stringify(HILFE) + "); console.log('GELADEN')"], {
    env: {...process.env, GW_TEST_PLAYWRIGHT: "/gibt/es/nicht", ...env}, encoding: "utf8",
  });
}

const ohne = lauf({GW_TEST_REQUIRE_BROWSER: ""});
assert.equal(ohne.status, 0, "ohne Schalter wird übersprungen: " + ohne.stderr);
assert.match(ohne.stdout, /^SKIP: playwright-core nicht gefunden/, "SKIP nennt den Grund: " + ohne.stdout);
assert.doesNotMatch(ohne.stdout, /GELADEN/, "nach dem Überspringen läuft nichts weiter");

const mit = lauf({GW_TEST_REQUIRE_BROWSER: "1"});
assert.equal(mit.status, 1, "mit GW_TEST_REQUIRE_BROWSER=1 scheitert der Lauf");
assert.match(mit.stderr, /FEHLT: playwright-core nicht gefunden/, "die Meldung nennt den Grund: " + mit.stderr);

const messdateien = fs.readdirSync(HIER).filter(n => n.endsWith("-browser.cjs"));
assert.ok(messdateien.length >= 6, "die Messdateien sind da: " + messdateien.join(", "));
for (const name of messdateien) {
  const quelle = fs.readFileSync(path.join(HIER, name), "utf8");
  assert.match(quelle, /require\("\.\/browser-start\.cjs"\)/, name + " nutzt den gemeinsamen Start");
  assert.doesNotMatch(quelle, /require\([^)]*playwright-core/, name + " lädt playwright-core nicht selbst");
}

// Ohne Seiten-URL dürfen die beiden Dateien, die eine Seite brauchen, nicht mit „url: expected string" abstürzen (#1623).
for (const name of ["breit-browser.cjs", "editor-browser.cjs"]) {
  const ohne = spawnSync(process.execPath, [path.join(HIER, name)], {
    env: {...process.env, GW_TEST_PLAYWRIGHT: "/gibt/es/nicht"}, encoding: "utf8",
  });
  assert.equal(ohne.status, 0, name + " überspringt ohne Seiten-URL: " + ohne.stderr);
  assert.match(ohne.stdout, /^SKIP: Seiten-URL fehlt/, name + " nennt den Grund: " + ohne.stdout);
  const streng = spawnSync(process.execPath, [path.join(HIER, name)], {
    env: {...process.env, GW_TEST_PLAYWRIGHT: "/gibt/es/nicht", GW_TEST_REQUIRE_BROWSER: "1"}, encoding: "utf8",
  });
  assert.equal(streng.status, 1, name + " scheitert mit GW_TEST_REQUIRE_BROWSER=1 ohne Seiten-URL");
  assert.match(streng.stderr, /^FEHLT: Seiten-URL fehlt/, name + " nennt den Grund streng: " + streng.stderr);
}

console.log("PASS: gemeinsamer Start überspringt ohne playwright-core, scheitert mit GW_TEST_REQUIRE_BROWSER=1, und " + messdateien.length + " Messdateien nutzen ihn; ohne Seiten-URL wird übersprungen");

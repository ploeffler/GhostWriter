// Sandbox-Kontingent (#1319): verbraucht/frei eindeutig, unbekannt ausdrücklich, Reset gekennzeichnet.
// Aufruf: node apps/web/tests/kontingent.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const src = fs.readFileSync(path.join(__dirname, "..", "kontingent-web.js"), "utf8");
const ctx = {console, ohQuotaReset:q => q && q.reset_at ? "14.12.2026, 00:00" : ""};
vm.createContext(ctx);
vm.runInContext(src + "\nthis.api = {kontingentWerte, ohQuotaText, ohQuotaRemaining};", ctx);
const api = ctx.api;

assert.equal(api.ohQuotaText({used_today:3, daily_limit:20}), "3/20 verbraucht · 17 frei");
assert.equal(api.ohQuotaText({used_today:20, daily_limit:20}), "20/20 verbraucht · 0 frei");
assert.equal(api.ohQuotaText({daily_limit:20, remaining:16}), "4/20 verbraucht · 16 frei");
assert.equal(api.ohQuotaText({used_today:3, daily_limit:20, reset_at:"2026-12-14T00:00:00Z"}), "3/20 verbraucht · 17 frei · Reset: 14.12.2026, 00:00");
assert.equal(api.ohQuotaText(null), "Kontingent unbekannt");
assert.equal(api.ohQuotaText({remaining:3}), "Kontingent unbekannt");
assert.equal(api.ohQuotaRemaining(null), null, "ohne Daten wird nicht vorschnell gesperrt");
assert.equal(api.ohQuotaRemaining({used_today:3, daily_limit:20}), 17);
assert.equal(api.ohQuotaRemaining({daily_limit:20, remaining:0}), 0);
console.log("kontingent.test.cjs: ok");

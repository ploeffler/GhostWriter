// Gemeinsame Ladehilfe der Web-Tests (#1216 U0): liest Quellen aus apps/web und lädt
// Provider-Kern und Einstellungen in denselben VM-Kontext wie die bisherigen Test-Stubs.
"use strict";
const fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const WEB = path.join(__dirname, "..");

function read(name) {
  return fs.readFileSync(path.join(WEB, name), "utf8");
}

function run(ctx, files) {
  if (!vm.isContext(ctx)) vm.createContext(ctx);
  for (const file of files) vm.runInContext(read(file), ctx, {filename: file});
  return ctx;
}

function settings(ctx, apiExpr, before, after) {
  run(ctx, [...(before || []), "ki-zugangszeilen-web.js", "ki-uebersicht-web.js", "ai/provider-core-web.js", "ai/anthropic-web.js", "ai/executor-web.js", "ai/lauf-anschluss-web.js", "bibliothek-reiter-web.js", "repo-abgleich-web.js", "einstellungen-web.js", ...(after || [])]);
  if (apiExpr) vm.runInContext("this.api = {" + apiExpr + "};", ctx);
  return ctx.api;
}

module.exports = {read, run, settings};

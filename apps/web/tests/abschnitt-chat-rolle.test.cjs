// #1502: Der Abschnitts-Chat heißt sichtbar „Assistent“, blendet Figurenzüge aus, beginnt ohne eigene
// Buchsitzung und nach „Neuer Chat“ frisch und trägt die feste Rolle im Prompt. Aufruf: node apps/web/tests/abschnitt-chat-rolle.test.cjs
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const read = f => fs.readFileSync(path.join(__dirname, "..", f), "utf8");
const src = read("abschnitt-breit-web.js");
const ctx = {GW_PORTS:{}, S:{}, store:{get(){ return ""; }, set(){}}, esc:String, document:{}, window:{}, console};
vm.createContext(ctx);
vm.runInContext(read("spaltengeruest-web.js") + "\n" + src + "\nthis.api = {wideChatPrompt, wideChatVisible, wideChatStartOpts, WCHAT_ROLE, WCHAT_FIGURE};", ctx);
const api = ctx.api;

// Feste Rolle: Assistent des Autors, ausdrücklich keine Figurenrolle
const prompt = api.wideChatPrompt("Abschnitt 1.1 „Anfang“:\nText", "Kürzer bitte");
assert.match(prompt, /Assistent des Autors/);
assert.match(prompt, /keine Figurenrolle, sofern nicht ausdrücklich gebeten/);
assert.match(prompt, /Kürzer bitte/);
assert.match(prompt, /<<<ALT/);
assert.match(prompt, /<<<NEU/);
assert.equal(/Antworte in der Rolle von/.test(prompt), false, "keine Figurenrolle im Abschnitts-Chat");

// Figurenzüge aus Altverläufen werden ausgeblendet, normale Züge bleiben
const msg = (from, text) => ({kind:"message", from, text});
assert.equal(api.wideChatVisible(msg("du", "Figurengespräch Gisela\n\nFrage:\nszia")), null);
assert.equal(api.wideChatVisible(msg("du", "Vorbereitung Figurengespräch Gisela")), null);
assert.equal(api.wideChatVisible(msg("Agent", "BEREIT")), null);
assert.equal(api.wideChatVisible(msg("Agent", "Figurengespräch Gisela\nAntworte in der Rolle")), null);
const keep = api.wideChatVisible(msg("du", "Wie kürze ich den Absatz?"));
assert.equal(keep.text, "Wie kürze ich den Absatz?");
const act = {kind:"action", text:"Werkzeug"};
assert.equal(api.wideChatVisible(act), act, "Werkzeugzeilen bleiben");

// Frische Sitzung ohne eigene Buchsitzung und nach „Neuer Chat“
assert.deepEqual(JSON.parse(JSON.stringify(api.wideChatStartOpts(false, false))), {newSession:true});
assert.deepEqual(JSON.parse(JSON.stringify(api.wideChatStartOpts(true, true))), {newSession:true});
assert.equal(api.wideChatStartOpts(true, false), null, "die eigene Buchsitzung wird weitergeführt");

// Sichtbare Namen, Knöpfe und Verdrahtung
assert.match(src, /<summary><b>Assistent<\/b><\/summary>/);
assert.match(src, /aria-label", "Assistent zum Abschnitt"/);
assert.match(src, /data-wchat="new">Neuer Chat</);
// #1581: der Chat sendet über den Buch-Anker; ohne Anker bleibt der bisherige Weg
assert.match(src, /const prompt = wideChatPrompt\(ctx\.text, text\)/);
assert.match(src, /GW_PORTS\.buchAnker/);
assert.match(src, /ohStart\(prompt, wideChatStartOpts\(ownBook, fresh\)/);
assert.match(src, /if \(b\.dataset\.wchat === "new"\) return newChat\(\)/);
assert.match(src, /hadFigure\) fresh = true/);
assert.match(src, /Figurenzüge sind ausgeblendet/);
console.log("abschnitt-chat-rolle.test.cjs: ok");

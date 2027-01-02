// Freigabe durch Übernahme in der Web-App (#1965). Aufruf: node apps/web/tests/auflage-freigabe.test.cjs
// Arbeitet niemand außer dem Eigentümer am Buch, gilt die Übernahme des Auflagen-Pakets als Freigabe
// (scripts/approval_authority.py, basis owner_merge). Deshalb sagt die App vor dem Übernehmen genau, was der
// Klick bewirkt; der zweite Klick auf denselben Knopf ist die Bestätigung. Bei einem Buch mit weiteren
// Personen im Team gibt die Übernahme nichts frei: die App sagt dort, dass der persönliche Review dazukommt.
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const read = f => fs.readFileSync(path.join(__dirname, "..", "..", "..", f), "utf8");

/* pulls: was `otherPRs` (apps/shared/s14-rueckgabe.js) über die offenen Pakete liefert. */
function make(pulls, cfg){
  const calls = [], merged = [];
  const ctx = {
    S:{owner:"ploeffler", repo:"r", readRef:"buch/a", book:{branch:"buch/a"},
       cfg:Object.assign({project:{title_short:"Testbuch"}}, cfg || {})},
    window:{scrollTo(){}},
    document:{addEventListener:(t, fn, capture) => calls.push({t, fn, capture}), querySelector:() => null, querySelectorAll:() => []},
    esc:s => String(s == null ? "" : s).replace(/[&<>"]/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c])),
    plural:(n, a, b) => `${n} ${n === 1 ? a : b}`, deDate:iso => iso || "",
    slug:t => String(t).toLowerCase(), tagSlug:t => String(t).toLowerCase(),
    busy(){}, crumbs(){}, msgBox:() => "", $:() => ({}), show(){}, console,
    otherPRs: async () => pulls || [],
    mergeOther: t => { merged.push(t.dataset.n); return "übernommen"; },
    GW_PORTS:{git:{}}
  };
  vm.createContext(ctx);
  vm.runInContext(read("apps/web/auflage-web.js")
    + "\nthis.api = {auPacket, auFreeNote, auTeamOthers, auMergeAsk};", ctx);
  return {ctx, calls, merged};
}
const button = (n) => ({dataset:{n}, textContent:"Übernehmen", html:"",
  insertAdjacentHTML(pos, html){ this.html = html; }});
const edition = (number, branch) => ({number, branch, title:`Auflage ${number}: Testbuch`});
const PACKET = "ghostwriter/auflagen/buch/a/auflage-3";

(async () => {
  // Alleinautor: der Satz nennt Auflage und Titel und sagt, dass die Übernahme freigibt
  let m = make();
  const solo = m.ctx.api.auFreeNote(edition(7, PACKET));
  assert.equal(solo.label, "Auflage freigeben und veröffentlichen");
  assert.match(solo.text, /^Damit gibst du Auflage 3 von „Testbuch“ frei und veröffentlichst sie\./);
  assert.match(solo.text, /Änderst du den Buchinhalt danach, gilt die Freigabe nicht mehr\./);
  assert.match(m.ctx.api.auFreeNote({number:8, head:{ref:"ghostwriter/auflagen/buch/a/auflage-4"}}).text, /Auflage 4/);
  assert.equal(m.ctx.api.auFreeNote(edition(9, "ghostwriter/auflagen/buch/b/auflage-3")), null, "Paket eines anderen Buchs");
  assert.equal(m.ctx.api.auFreeNote(edition(9, "claude/thema")), null, "kein Auflagen-Paket");
  assert.equal(m.ctx.api.auFreeNote(null), null);

  // Team: nur der Eigentümer eingetragen bleibt Alleinautor, eine weitere Person nicht
  m = make([], {team:[{github:"ploeffler", role:"owner"}]});
  assert.equal(m.ctx.api.auTeamOthers(), false);
  assert.match(m.ctx.api.auFreeNote(edition(7, PACKET)).text, /frei und veröffentlichst sie/);
  for (const team of ([[{github:"ploeffler", role:"owner"}, {github:"ben", role:"editor"}],
                       [{name:"Nicht zuordenbar", role:"editor"}],
                       "kaputt"])) {
    m = make([], {team});
    assert.equal(m.ctx.api.auTeamOthers(), true, JSON.stringify(team));
    const note = m.ctx.api.auFreeNote(edition(7, PACKET));
    assert.equal(note.label, "Auflage übernehmen");
    assert.match(note.text, /^Damit übernimmst du Auflage 3 von „Testbuch“ ins Buch\./);
    assert.match(note.text, /Freigegeben ist sie damit nicht/);
    assert.match(note.text, /persönlichen Review/);
    assert.doesNotMatch(note.text, /veröffentlichst sie/);
  }

  // Erster Klick zeigt den Satz, übernimmt nichts; zweiter Klick übernimmt wie bisher
  m = make([edition(7, PACKET)]);
  const btn = button("7");
  await m.ctx.api.auMergeAsk(btn);
  assert.equal(btn.dataset.sure, "1");
  assert.equal(btn.textContent, "Auflage freigeben und veröffentlichen");
  assert.match(btn.html, /Damit gibst du Auflage 3 von „Testbuch“ frei und veröffentlichst sie\./);
  assert.deepEqual(m.merged, [], "der erste Klick übernimmt nichts");
  await m.ctx.api.auMergeAsk(btn);
  assert.deepEqual(m.merged, ["7"]);

  // Ein Paket ohne Auflagenbezug geht ohne Zwischenschritt an den allgemeinen Knopf
  m = make([edition(8, "claude/thema")]);
  const other = button("8");
  await m.ctx.api.auMergeAsk(other);
  assert.deepEqual(m.merged, ["8"]);
  assert.equal(other.dataset.sure, undefined, "kein zweiter Schritt für andere Pakete");

  // Der Zusatz hängt in der Einfangphase und fängt nur den Übernehmen-Knopf ab
  m = make([edition(7, PACKET)]);
  const capture = m.calls.find(c => c.t === "click" && c.capture === true);
  assert.ok(capture, "Zuhörer in der Einfangphase");
  const ev = {target:{closest:() => button("7")}, preventDefault(){ this.p = 1; }, stopPropagation(){ this.s = 1; }};
  await capture.fn(ev);
  assert.equal(ev.s, 1, "der allgemeine Knopf übernimmt nicht zusätzlich");
  assert.equal(ev.p, 1);
  const harmlos = {target:{closest:() => null}};
  capture.fn(harmlos);
  assert.equal(harmlos.s, undefined, "andere Klicks bleiben unberührt");
  console.log("✓ Freigabe durch Übernahme in der Web-App (#1965)");
})();

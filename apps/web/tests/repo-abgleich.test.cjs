// #1820 (Q507): Repository-Abgleich als erster Schritt beim Öffnen, Verbinden und vor dem Senden.
// Aufruf: node apps/web/tests/repo-abgleich.test.cjs
"use strict";
const assert = require("node:assert/strict");
const harness = require("./harness-web.cjs");

function make(o){
  o = o || {};
  const gelesen = [];
  const ctx = {
    S:{readRef:"buch/a", head:"abcdef1234567890", book:{branch:"buch/a"}},
    getFile: o.getFile || (async (pfad, ref) => { gelesen.push({pfad, ref}); return {text:"neu: " + pfad, commit:"fedcba9876543210"}; }),
    console
  };
  harness.run(ctx, ["repo-abgleich-web.js"]);
  ctx.gelesen = gelesen;
  return ctx;
}

(async () => {
  // 1) Kurzform und Zeit
  {
    const api = make();
    assert.equal(api.gwAbgleichKurz("abcdef1234567890"), "abcdef1", "sieben Zeichen");
    assert.equal(api.gwAbgleichKurz("buch/a"), "", "ein Branch-Name ist kein Commit");
    assert.equal(api.gwAbgleichKurz(""), "");
    assert.equal(api.gwAbgleichZeit(new Date(2026, 11, 22, 18, 27)), "18:27", "Uhrzeit zweistellig");
  }

  // 2) Der Befehl: fetch, Branch wählen, nur vorspulen, keine Gewalt
  {
    const api = make(), befehl = api.gwAbgleichBefehl("buch/a");
    assert.match(befehl, /git fetch origin --prune/, "holt den Stand");
    assert.match(befehl, /git checkout -q 'buch\/a'/, "wählt den Branch");
    assert.match(befehl, /git merge --ff-only/, "spult nur vor");
    assert.match(befehl, /git status --porcelain/, "prüft ungespeicherte Änderungen");
    assert.doesNotMatch(befehl, /reset --hard|--force|\bpush\b/, "keine Gewalt, kein Push");
    assert.match(befehl, /exit 0/, "endet freundlich, damit die Ausgabe lesbar bleibt");
    assert.equal(api.gwAbgleichBefehl(""), api.gwAbgleichBefehl("").replace(/git checkout/, ""),
      "ohne Branch wird nicht umgeschaltet");
  }

  // 3) Branch-Namen mit unerwarteten Zeichen werden nicht ausgeführt
  {
    const api = make();
    for (const boese of ["buch/a; rm -rf /", "a b", "-x", "a..b", "$(id)", ""]){
      if (!boese){ continue; }
      assert.throws(() => api.gwAbgleichBefehl(boese), /unerwartete Zeichen|Branch/, boese);
    }
    assert.doesNotThrow(() => api.gwAbgleichBefehl("buch/band-1.2"), "übliche Namen gehen");
  }

  // 4) Auswertung der Marken
  {
    const api = make(), lese = text => api.gwAbgleichAuswertung(text);
    const aktuell = lese("Kram\nGW-ABGLEICH aktuell a9434f5\nmehr");
    assert.equal(aktuell.state + "|" + aktuell.sha + "|" + aktuell.anzahl + "|" + aktuell.zeile,
      "aktuell|a9434f5|0|GW-ABGLEICH aktuell a9434f5", "aktuell mit Commit");
    assert.equal(lese("GW-ABGLEICH aktualisiert 1234567").state, "aktualisiert");
    assert.equal(lese("GW-ABGLEICH schmutzig 1234567").state, "schmutzig");
    assert.equal(lese("GW-ABGLEICH divergiert 1234567").state, "divergiert");
    assert.equal(lese("GW-ABGLEICH keine_spur").state, "keine_spur");
    assert.equal(lese("GW-ABGLEICH fehler fetch 1234567").state, "fehler");
    const voraus = lese("GW-ABGLEICH voraus 1234567 3");
    assert.equal(voraus.state, "voraus");
    assert.equal(voraus.sha, "1234567", "Commit steht vor der Zahl der eigenen Commits");
    assert.equal(voraus.anzahl, 3);
    assert.equal(lese("nichts dergleichen").state, "unbekannt", "ohne Marke bleibt es unbekannt");
  }

  // 5) Anzeige in Alltagssprache
  {
    const api = make();
    assert.equal(api.gwAbgleichText({state:"aktuell", sha:"a9434f5"}, {zeit:"18:27"}), "Stand aktuell (a9434f5, 18:27).");
    assert.equal(api.gwAbgleichText({state:"aktualisiert", sha:"a9434f5"}), "Stand wurde aktualisiert (a9434f5).");
    const fehler = api.gwAbgleichText({state:"fehler", sha:"a9434f5"});
    assert.match(fehler, /Abgleich fehlgeschlagen, Stand von a9434f5/);
    assert.match(fehler, /Erneut versuchen/, "der Ausweg steht in der Meldung");
    assert.match(api.gwAbgleichText({state:"schmutzig", sha:"a9434f5"}), /nicht gespeicherte Änderungen/);
    assert.match(api.gwAbgleichText({state:"schmutzig", sha:"a9434f5"}), /Nichts wurde überschrieben/);
    assert.match(api.gwAbgleichText({state:"divergiert", sha:"a9434f5"}), /auseinandergelaufen/);
    assert.match(api.gwAbgleichText({state:"voraus", sha:"a9434f5", anzahl:2}), /2 eigene Commits/);
    assert.match(api.gwAbgleichText({state:"unbekannt"}), /unbekannt/);
    assert.match(api.gwAbgleichText({state:"unbekannt"}), /Erneut versuchen/);
  }

  // 6) Ruhezeit: einmal je Gespräch, `force` überspringt sie
  {
    const api = make(), jetzt = 1000000;
    assert.equal(api.gwAbgleichFaellig({id:"", at:0}, "conv-1", jetzt, false), true, "erster Lauf");
    assert.equal(api.gwAbgleichFaellig({id:"conv-1", at:jetzt - 1000}, "conv-1", jetzt, false), false, "kurz danach nicht");
    assert.equal(api.gwAbgleichFaellig({id:"conv-1", at:jetzt - 61000}, "conv-1", jetzt, false), true, "nach einer Minute wieder");
    assert.equal(api.gwAbgleichFaellig({id:"conv-1", at:jetzt - 1000}, "conv-1", jetzt, true), true, "force: nach einer Pause");
    assert.equal(api.gwAbgleichFaellig({id:"conv-2", at:jetzt - 1000}, "conv-1", jetzt, false), true, "anderes Gespräch, eigener Lauf");
  }

  // 7) Weg ohne Arbeitsordner: Text frisch lesen (Anthropic)
  {
    const api = make(), teile = [{pfad:"buch/a/kapitel-01/abschnitt-1.md", titel:"1.1", text:"alt"}];
    const frisch = await api.gwAbgleichTeileFrisch(teile, {});
    assert.equal(frisch.teile[0].text, "neu: buch/a/kapitel-01/abschnitt-1.md", "der neue Text kommt aus GitHub");
    assert.equal(frisch.teile[0].geaendert, true);
    assert.equal(frisch.geaendert.join(","), "buch/a/kapitel-01/abschnitt-1.md");
    assert.equal(frisch.teile[0].titel, "1.1", "Titel und Pfad bleiben");
    assert.match(frisch.hinweis, /Stand wurde aktualisiert/);
    assert.equal(api.gelesen[0].ref, "buch/a", "gelesen wird am Branch, nicht am alten Commit");

    const gleich = await api.gwAbgleichTeileFrisch([{pfad:"x.md", text:"neu: x.md"}], {});
    assert.equal(gleich.teile[0].geaendert, false);
    assert.equal(gleich.hinweis, "Stand aktuell.");

    const kaputt = make({getFile: async () => { throw new Error("404"); }});
    const aus = await kaputt.gwAbgleichTeileFrisch([{pfad:"weg.md", text:"alt"}], {});
    assert.equal(aus.teile[0].text, "alt", "nicht lesbar: der bisherige Text geht mit");
    assert.match(aus.hinweis, /Nicht neu gelesen/);
    assert.equal(aus.fehlt.join(","), "weg.md");
  }

  // 8) Ohne Leser oder Pfad bleibt es beim alten Text, ohne Fehler
  {
    const ctx = {S:{readRef:"buch/a"}, console};
    harness.run(ctx, ["repo-abgleich-web.js"]);
    assert.equal(await ctx.gwAbgleichDateiFrisch("x.md", {}), null, "ohne getFile kein Neu-Lesen");
    const api = make();
    assert.equal(await api.gwAbgleichDateiFrisch("", {}), null, "ohne Pfad kein Neu-Lesen");
    assert.equal((await api.gwAbgleichTeileFrisch(null, {})).teile.length, 0, "ohne Teile nichts zu tun");
  }

  console.log("repo-abgleich: alle Prüfungen bestanden");
})().catch(e => { console.error(e); process.exit(1); });

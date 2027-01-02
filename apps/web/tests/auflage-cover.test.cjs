// Formatprüfung der Vorderseite in der Web-App (#1964). Aufruf: node apps/web/tests/auflage-cover.test.cjs
// Dieselbe Regel und Toleranz wie scripts/build_cover.py (front_fit, FRONT_TOLERANCE 2 %, Beschnitt bis 6,5 mm),
// geprüft an den Maßen der Datei: 1080 × 1620 Pixel bei A5 (148 × 210 mm) sind 5 % Abweichung.
// Der Zwischenstand gehört zu Buch, Lesestand und cover.front; nach einem Buchwechsel wird neu geladen.
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const read = f => fs.readFileSync(path.join(__dirname, "..", "..", "..", f), "utf8");

/* PNG mit den angegebenen Maßen als Base64 (die App liest nur Signatur und IHDR). */
function pngB64(w, h){
  const b = Buffer.alloc(24);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b, 0);
  b.writeUInt32BE(13, 8); b.write("IHDR", 12, "latin1"); b.writeUInt32BE(w, 16); b.writeUInt32BE(h, 20);
  return b.toString("base64");
}
/* PDF mit einer MediaBox in Punkten (72 pt = 25,4 mm). */
const pdfB64 = (wMm, hMm, key = "MediaBox") => Buffer.from(
  `%PDF-1.4\n1 0 obj\n<< /Type /Pages /Kids [2 0 R] >>\nendobj\n2 0 obj\n<< /Type /Page /${key} [0 0 `
  + `${(wMm * 72 / 25.4).toFixed(2)} ${(hMm * 72 / 25.4).toFixed(2)}] >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n`,
  "latin1").toString("base64");

/* blobs: Pfad → Base64 oder (Pfad, Lesestand) → Base64, damit zwei Bücher verschiedene Dateien haben. */
function make(cfg, blobs){
  const ctx = {
    S:{owner:"o", repo:"r", readRef:"buch/a", book:{branch:"buch/a", editions:[]}, cfg, idx:{}, struct:[], login:"anna"},
    window:{scrollTo(){}}, document:{addEventListener(){}, querySelector:() => null, querySelectorAll:() => []},
    esc:s => String(s == null ? "" : s).replace(/[&<>"]/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c])),
    plural:(n, a, b) => `${n} ${n === 1 ? a : b}`, deDate:iso => iso || "",
    slug:t => String(t).toLowerCase().replace(/[^a-z0-9]+/g, "-"), tagSlug:t => String(t).toLowerCase(),
    btoa:s => Buffer.from(s, "binary").toString("base64"), atob:s => Buffer.from(s, "base64").toString("binary"),
    busy(){}, crumbs(){}, msgBox:() => "", $:() => ({}), show(){}, console,
    GW_PORTS:{git:{getBlob: async (p, ref) => {
      const b = typeof blobs === "function" ? blobs(p, ref) : (blobs || {})[p];
      if (!b) throw {status:404, message:"Not Found"};
      return {b64:b, mime:"application/octet-stream"};
    }}}
  };
  vm.createContext(ctx);
  vm.runInContext(read("apps/web/auflage-web.js")
    + "\nthis.api = {auFrontLoad, auFrontEnsure, auFrontState, auFrontProblem, auFrontNote, auCheck, AU, auFrontSize, auFrontUses};", ctx);
  return ctx;
}
const cfg = (cover, ts) => ({project:{title_short:"Testbuch", current_edition:1}, structure:{chapters:[]},
  typesetting:Object.assign({page_size:"a5", formats:["pdf", "epub"]}, ts || {}), cover:cover || {}});
const frei = () => ({chapters:[{id:"ch-1", number:1, title:"Anfang", status:"approved", markers:{},
  sections:[{id:"sec-1", number:"1.1", title:"A", status:"approved"}]}], matter:[]});

(async () => {
  // 1080 × 1620 Pixel bei A5: 5 % Abweichung, wie im Issue beobachtet – Ist- und Soll-Maß stehen im Text
  let ctx = make(cfg({front:"cover/vorderseite.png"}), {"cover/vorderseite.png":pngB64(1080, 1620)});
  ctx.S.idx = frei();
  await ctx.api.auFrontEnsure(true);
  const p = ctx.api.auFrontProblem(["pdf", "epub"]);
  assert.match(p, /Vorderseite cover\/vorderseite\.png \(1080 × 1620 Pixel\)/, p);
  assert.match(p, /passt nicht zum Buchformat 148 × 210 mm/, p);
  assert.match(p, /weicht um 5 % ab/, p);
  assert.match(ctx.api.auFrontNote(["pdf", "epub"]), /1080 × 1620 Pixel, Soll 148 × 210 mm – passt nicht \(5 % Abweichung, erlaubt 2 %\)/);

  // auCheck nimmt das Hindernis auf, damit kein Auflagen-Paket entsteht
  ctx.api.AU.formats = ["pdf", "epub"];
  const geprueft = await ctx.api.auCheck();
  assert.ok(geprueft.some(t => /passt nicht zum Buchformat/.test(t)), geprueft.join(" | "));

  // keine Vorderseite in den gewählten Formaten: kein Hindernis, auch nicht bei unpassendem Cover
  assert.equal(ctx.api.auFrontProblem(["docx"]), "");
  assert.equal(ctx.api.auFrontProblem(["pdf", "docx"]), "");   // pdf_cover proof, nicht always
  ctx.api.AU.formats = ["docx"];
  const ohne = await ctx.api.auCheck();
  assert.ok(!ohne.some(t => /Vorderseite/.test(t)), ohne.join(" | "));

  // passendes Bild und PDF mit Beschnitt: kein Hindernis
  ctx = make(cfg({front:"cover/passend.png"}), {"cover/passend.png":pngB64(1480, 2100)});
  await ctx.api.auFrontEnsure(true);
  assert.equal(ctx.api.auFrontProblem(["epub"]), "");
  assert.match(ctx.api.auFrontNote(["epub"]), /Soll 148 × 210 mm – passt\./);
  ctx = make(cfg({front:"cover/passend.pdf"}, {pdf_cover:"always"}), {"cover/passend.pdf":pdfB64(154, 216, "TrimBox")});
  await ctx.api.auFrontEnsure(true);
  assert.equal(ctx.api.auFrontProblem(["pdf"]), "", "Beschnitt 3 mm je Kante zählt nicht");
  ctx = make(cfg({front:"cover/eng.pdf"}, {pdf_cover:"always"}), {"cover/eng.pdf":pdfB64(140, 210)});
  await ctx.api.auFrontEnsure(true);
  assert.match(ctx.api.auFrontProblem(["pdf"]), /\(140,0 × 210,0 mm\)[\s\S]*148 × 210 mm/, ctx.api.auFrontProblem(["pdf"]));

  // fehlende Datei ist ein Hindernis, mit Covervorlage nicht (die entsteht im Buchformat)
  ctx = make(cfg({front:"cover/fehlt.png"}), {});
  await ctx.api.auFrontEnsure(true);
  assert.match(ctx.api.auFrontProblem(["epub"]), /cover\/fehlt\.png fehlt im Buch/);
  ctx = make(cfg({front:"cover/fehlt.png", template:"plain"}), {});
  await ctx.api.auFrontEnsure(true);
  assert.equal(ctx.api.auFrontProblem(["epub"]), "");

  // nicht lesbare Größe (etwa gepackte Objektströme): die App blockiert nicht, der Bau prüft
  ctx = make(cfg({front:"cover/dunkel.pdf"}, {pdf_cover:"always"}),
    {"cover/dunkel.pdf":Buffer.from("%PDF-1.5\n%%EOF\n", "latin1").toString("base64")});
  await ctx.api.auFrontEnsure(true);
  assert.equal(ctx.api.auFrontProblem(["pdf"]), "");
  assert.match(ctx.api.auFrontNote(["pdf"]), /ließ sich hier nicht lesen/);

  // Buchübersicht: der Hinweis erscheint nur, wenn es nicht passt
  ctx = make(cfg({front:"cover/vorderseite.png"}), {"cover/vorderseite.png":pngB64(1080, 1620)});
  assert.match(await ctx.GW_PORTS.workCards(), /Soll 148 × 210 mm/);
  ctx = make(cfg({front:"cover/passend.png"}), {"cover/passend.png":pngB64(1480, 2100)});
  assert.doesNotMatch(await ctx.GW_PORTS.workCards(), /Vorderseite cover\/passend\.png/);

  // Buchwechsel A → B (#1964): der Stand von A gilt für B nicht mehr, Übersicht und Prüfung laden neu
  const buchA = cfg({front:"cover/vorderseite.png"}), buchB = cfg({front:"cover/passend.png"});
  const zwei = (pfad, ref) => ref === "buch/a" ? {"cover/vorderseite.png":pngB64(1080, 1620)}[pfad]
                                               : {"cover/passend.png":pngB64(1480, 2100)}[pfad];
  ctx = make(buchA, zwei);
  ctx.S.idx = frei();
  assert.match(await ctx.GW_PORTS.workCards(), /passt nicht \(5 % Abweichung/, "A ist unpassend");
  ctx.S.cfg = buchB; ctx.S.readRef = "buch/b"; ctx.S.book.branch = "buch/b";
  assert.equal(ctx.api.auFrontProblem(["epub"]), "", "kein fremder Stand vor dem Neuladen");
  assert.equal(ctx.api.auFrontNote(["epub"]), "", "kein fremder Hinweis vor dem Neuladen");
  assert.equal((await ctx.api.auCheck()).length, 0, "B passt; auCheck lädt für B neu");
  assert.doesNotMatch(await ctx.GW_PORTS.workCards(), /Vorderseite cover\/passend\.png/, "die Übersicht zeigt B, nicht A");
  ctx.S.cfg = buchA; ctx.S.readRef = "buch/a"; ctx.S.book.branch = "buch/a";
  assert.match(await ctx.GW_PORTS.workCards(), /Vorderseite cover\/vorderseite\.png/, "zurück auf A: wieder das Maß von A");

  // ausgetauschte Datei am selben Pfad: die Buchübersicht lädt neu statt die alte Warnung zu behalten
  const wechsel = {"cover/vorderseite.png":pngB64(1080, 1620)};
  ctx = make(cfg({front:"cover/vorderseite.png"}), pfad => wechsel[pfad]);
  assert.match(await ctx.GW_PORTS.workCards(), /passt nicht \(5 % Abweichung/);
  wechsel["cover/vorderseite.png"] = pngB64(1480, 2100);
  assert.doesNotMatch(await ctx.GW_PORTS.workCards(), /Vorderseite cover\/vorderseite\.png/, "neue Datei, kein alter Hinweis");

  process.stdout.write("auflage-cover: ok\n");
})().catch(e => { console.error(e); process.exit(1); });

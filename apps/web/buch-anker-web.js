/* Buch-Anker (#1581, Q395): ein Gespräch je Buch in der Sandbox der Bibliothek, kein eigener Sandbox-Start und
   kein Verbrauch aus dem Tageskontingent. Der Anker wird erst beim ersten Senden gebaut, nie beim Seitenaufbau;
   beim Buchwechsel wird der alte Eintrag verworfen (das Gespräch selbst räumt #1509 nach Frist ab). Die Regeln
   stammen aus der Konto-Vorprüfung V3 (19.12.2026, `docs/openhands-api-notes.md`): im selben Ordner schreibt nur
   einer, und ein eigenes Arbeitsverzeichnis je Gespräch sprengt die Sandbox. */
const GW_ANKER_KEY = "gw.ki.buch.anker", GW_ANKER_SEEN = "gw.ki.buch.anker.gesehen", GW_ANKER_KURZ = 4200;
function buchAnkerKey(){
  return typeof S !== "undefined" && S && S.book && S.owner && S.repo
    ? S.owner + "/" + S.repo + "#" + (S.book.branch || "") : "";
}
function buchAnkerAll(){
  try { const o = JSON.parse(store.get(GW_ANKER_KEY) || "{}"); return o && typeof o === "object" ? o : {}; } catch (e) { return {}; }
}
function buchAnkerGet(key){ return key ? (buchAnkerAll()[key] || null) : null; }
function buchAnkerSet(key, rec){
  if (!key || !rec || !rec.conversation_id) return;
  const o = buchAnkerAll(); o[key] = rec; store.set(GW_ANKER_KEY, JSON.stringify(o));
}
function buchAnkerDrop(key){
  const o = buchAnkerAll(); if (!key || !o[key]) return false;
  delete o[key]; store.set(GW_ANKER_KEY, Object.keys(o).length ? JSON.stringify(o) : ""); return true;
}
/* Der Buchstand ist der gelesene Commit: ändert er sich, ist das Kontextpaket veraltet.
   `S.readRef` ist beim Öffnen ein Branch-Name; als Stand zählt der Commit aus `S.head` (#1820). */
function buchAnkerStand(){
  const s = (typeof S !== "undefined" && S) || {};
  const head = String(s.head || "");
  return /^[0-9a-f]{7,40}$/i.test(head) ? head : String(s.readRef || "");
}
function buchAnkerStandKurz(stand){ const s = String(stand || buchAnkerStand()); return s ? s.slice(0, 7) : "unbekannt"; }
/* weiter = Anker passt zum Buchstand; neu = bauen (fehlt, gehört zu einem anderen Stand oder wurde verworfen). */
function buchAnkerPlan(rec, stand){
  const jetzt = stand || buchAnkerStand();
  if (!rec || !rec.conversation_id) return {aktion:"neu", grund:"kein Anker für dieses Buch"};
  if (rec.verworfen) return {aktion:"neu", grund:"Anker wurde beim Buchwechsel verworfen"};
  if (String(rec.stand || "") !== jetzt) return {aktion:"neu", grund:"Buchstand hat sich geändert"};
  return {aktion:"weiter", grund:"Anker passt zum Buchstand"};
}
/* Kontextpaket: Buchprofil, Gliederung, Commit-Stand und Sicherungen als Verweis, nie Buchtext. */
function buchAnkerPaket(opts){
  const o = opts || {}, key = buchAnkerKey(), p = (typeof S !== "undefined" && S && S.cfg && S.cfg.project) || {};
  const kap = typeof chapters === "function" ? chapters() : [];
  const abschnitte = kap.reduce((n, c) => n + ((c.sections || []).length), 0);
  const sicherungen = Number.isFinite(o.sicherungen) ? o.sicherungen : null;
  const zeilen = [
    "BUCH-ANKER " + key,
    "Buch: " + (p.title || (S && S.book && S.book.title) || "ohne Titel") + (p.author ? " · " + p.author : ""),
    "Typ/Zielgruppe/Sprache: " + [p.book_type, p.target_audience, p.language].filter(Boolean).join(" · "),
    "Stand des Buch-Branches: " + buchAnkerStandKurz() + " (Commit " + (buchAnkerStand() || "unbekannt") + ")",
    "Branch im Arbeitsordner: " + ((S && S.book && S.book.branch) || "unbekannt")
      + " – vor der ersten Änderung `git fetch origin --prune && git checkout <Branch> && git merge --ff-only @{u}`"
      + " ausführen (nur vorspulen, kein reset --hard, kein Force); der Ordner wird mit anderen Büchern geteilt,"
      + " und `selected_branch` greift nur beim ersten Anlegen (Handprobe 20.12.2026, #1820).",
    "Standabgleich: bei ungespeicherten Änderungen oder auseinandergelaufenem Branch anhalten und melden, statt zu überschreiben.",
    "Gliederung: " + kap.length + " Kapitel, " + abschnitte + " Abschnitte",
    "Offenes Änderungspaket: " + (S && S.pr && S.pr.number ? "PR #" + S.pr.number : "keins"),
    "Offene Sicherungen: " + (sicherungen == null ? "nicht geprüft" : sicherungen ? sicherungen + " noch nicht übernommen" : "keine"),
    "Regeln: ein Gespräch je Buch, ein Schreiber im Arbeitsordner, keine Buchtexte hierher kopieren (nur Verweise)."
  ];
  const text = zeilen.filter(z => !/: $/.test(z) && !/: ·/.test(z)).join("\n");
  return text.length > GW_ANKER_KURZ ? text.slice(0, GW_ANKER_KURZ) : text;
}
function buchAnkerQuotaHinweis(quota){
  const q = quota && typeof quota === "object" ? quota : null;
  const used = q && Number.isFinite(Number(q.sandboxes_used ?? q.used)), limit = q && Number.isFinite(Number(q.sandboxes_limit ?? q.limit));
  if (used && limit) return "Sandbox-Kontingent heute: " + used + " von " + limit + " verbraucht.";
  if (typeof ohQuotaBlocksNewSandbox === "function" && ohQuotaBlocksNewSandbox())
    return "Sandbox-Kontingent erschöpft: eine neue Sandbox ist heute gesperrt. Der Buch-Anker arbeitet in der bestehenden Sandbox weiter.";
  return "";
}
/* Beim Buchwechsel wird der Anker des vorigen Buchs verworfen. Kein Netzaufruf, kein Bauen beim Seitenaufbau. */
function buchAnkerWach(){
  const key = buchAnkerKey(), prev = String(store.get(GW_ANKER_SEEN) || "");
  if (key === prev) return "";
  store.set(GW_ANKER_SEEN, key);
  if (prev && prev !== key && buchAnkerDrop(prev)) return prev;
  return "";
}
/* Offene Sicherungen sind die Änderungspakete, die noch nicht im Buch sind (`otherPRs`). Fehlt der Leser, bleibt es offen. */
async function buchAnkerSicherungen(){
  if (typeof otherPRs !== "function") return null;
  try { const l = await otherPRs(); return Array.isArray(l) ? l.length : null; } catch (e) { return null; }
}
/* Erst beim ersten Senden: Anker prüfen, wecken und – falls nötig – mit frischem Kontextpaket bauen. */
async function buchAnkerBereit(){
  const key = buchAnkerKey();
  if (!key) return {aktion:"keins", hinweis:"Ohne offenes Buch gibt es keinen Buch-Anker."};
  if (typeof ohKey === "function" && !ohKey()) return {aktion:"ohne-schlüssel", hinweis:"Ohne OpenHands-Schlüssel wird nichts gebaut."};
  if (typeof ohConsentLoad === "function") await ohConsentLoad();
  if (typeof ohConsentOk === "function" && !ohConsentOk()) return {aktion:"ohne-zustimmung", hinweis:"Ohne Zustimmung der Bibliothek wird nichts gebaut."};
  const plan = buchAnkerPlan(buchAnkerGet(key), buchAnkerStand());
  const paket = buchAnkerPaket({sicherungen: await buchAnkerSicherungen()});
  if (plan.aktion === "weiter"){
    const rec = buchAnkerGet(key); buchAnkerSet(key, Object.assign({}, rec, {at:Date.now()}));
    /* Vor dem Senden abgleichen (#1820): der Ordner wird geteilt, ein neuer Commit von anderer Stelle wäre
       sonst unbemerkt. Kein Modellaufruf; ein Fehlschlag steht im Hinweis, gesendet wird trotzdem. */
    const abgleich = typeof ohAnkerRepoNeu === "function"
      ? await ohAnkerRepoNeu({conversation_id:rec.conversation_id}, {force:true, branch:(S.book && S.book.branch) || ""})
        .catch(() => "") : "";
    return {aktion:"weiter", id:rec.conversation_id, sandbox_id:rec.sandbox_id, paket, grund:plan.grund,
      abgleich:abgleich.trim(), hinweis:abgleich.trim()};
  }
  let anker = await (typeof ohAnchorResolve === "function" ? ohAnchorResolve() : Promise.resolve(null)).catch(() => null);
  if (!anker || !anker.sandbox_id){
    if (typeof ohQuotaBlocksNewSandbox === "function" && ohQuotaBlocksNewSandbox())
      return {aktion:"kontingent", paket, grund:plan.grund,
        hinweis:"Sandbox-Kontingent erschöpft: eine neue Sandbox ist heute gesperrt. " + buchAnkerQuotaHinweis()};
    if (typeof ohSandboxCreate !== "function")
      return {aktion:"ohne-sandbox", paket, grund:plan.grund,
        hinweis:"Für dieses Buch fehlt noch die Sandbox der Bibliothek. Sie wird beim ersten Auftrag angelegt; " + buchAnkerQuotaHinweis()};
    try {
      const neu = await ohSandboxCreate();
      anker = await (typeof ohAnchorResolve === "function" ? ohAnchorResolve() : Promise.resolve(null)).catch(() => null);
      if (!anker || !anker.sandbox_id) anker = neu && neu.sandbox_id ? {conversation_id:neu.id, sandbox_id:neu.sandbox_id} : null;
    } catch (e) {
      return {aktion:"ohne-sandbox", paket, grund:plan.grund,
        hinweis:(e && e.message) || "Die Sandbox der Bibliothek ließ sich nicht anlegen."};
    }
    if (!anker || !anker.sandbox_id)
      return {aktion:"ohne-sandbox", paket, grund:plan.grund, hinweis:"Die Sandbox der Bibliothek ist noch nicht bestätigt. Bitte erneut senden."};
  }
  if (typeof sandboxWachPruefen === "function"){
    const wach = await sandboxWachPruefen(anker).catch(() => ({state:"unbekannt"}));
    if (wach.state === "missing")
      return {aktion:"sandbox-fehlt", paket, grund:plan.grund,
        hinweis:"Die Sandbox der Bibliothek ist nicht mehr vorhanden. In den Einstellungen „Sandbox anlegen“ (nennt Bibliothek, Buch, Repository, Branch und Kosten); von selbst wird nichts angelegt."};
  }
  const ai = typeof ohAiConfig === "function" ? await ohAiConfig().catch(() => ({})) : {};
  const body = {sandbox_id:anker.sandbox_id, source_conversation_id:anker.conversation_id, sandbox_workspace:"same",
    selected_repository:S.owner + "/" + S.repo, title:"Buch-Anker: " + key,
    initial_message:{content:[{type:"text", text:paket}], run:false}};
  if (S.book.branch) body.selected_branch = S.book.branch;
  if (ai && ai.llm_model) body.llm_model = ai.llm_model;
  const tags = typeof ohTagsContext === "function" ? ohTagsContext({auftrag:"buchanker", rolle:"anker", model:ai && ai.llm_model}) : null;
  const started = await ohFetch("/api/v1/app-conversations", {method:"POST", body:JSON.stringify(body)});
  const run = typeof ohWaitStart === "function" ? await ohWaitStart(started, {key, book:typeof ohConsentBook === "function" ? ohConsentBook() : "", kind:"buchanker", sandbox_id:anker.sandbox_id, tags}) : started;
  const id = run && (run.id || run.conversation_id);
  if (!id) return {aktion:"ohne-sitzung", paket, grund:plan.grund,
    hinweis:"Der Buch-Anker ist noch nicht bestätigt. Bitte erneut senden; es wird kein zweites Gespräch gebaut."};
  const rec = {conversation_id:id, sandbox_id:anker.sandbox_id, stand:buchAnkerStand(), at:Date.now(), grund:plan.grund};
  buchAnkerSet(key, rec);
  if (typeof ohBookSet === "function") ohBookSet(key, {conversation_id:id, sandbox_id:anker.sandbox_id, at:rec.at});
  if (typeof ohMetric === "function") ohMetric("buchanker_neu");
  return {aktion:"neu", id, sandbox_id:anker.sandbox_id, paket, grund:plan.grund, hinweis:""};
}
/* Senden geht immer über den Anker des offenen Buchs. */
async function buchAnkerSenden(text){
  const q = String(text || "").trim();
  if (!q) return {ok:false, hinweis:"Keine Frage angegeben."};
  const b = await buchAnkerBereit();
  if (!b.id) return {ok:false, hinweis:b.hinweis || "Der Buch-Anker ist nicht bereit.", aktion:b.aktion};
  try { await ohSend(b.id, q); return {ok:true, id:b.id, aktion:b.aktion, hinweis:b.hinweis}; }
  catch (e) { return {ok:false, id:b.id, aktion:b.aktion, hinweis:(e && e.message) || "Der Buch-Anker hat nicht geantwortet."}; }
}
/* Ein Anschluss für die Oberfläche: Einstellungen und Chat greifen hier an, statt die Ablage selbst zu lesen. */
if (typeof GW_PORTS !== "undefined") GW_PORTS.buchAnker = {key:buchAnkerKey, get:buchAnkerGet, paket:buchAnkerPaket, plan:buchAnkerPlan, bereit:buchAnkerBereit, senden:buchAnkerSenden, wach:buchAnkerWach, verwerfen:() => buchAnkerDrop(buchAnkerKey())};
if (typeof GW_PORTS !== "undefined"){
  const prev = GW_PORTS.afterRender;
  GW_PORTS.afterRender = (name, root) => { if (prev) prev(name, root); buchAnkerWach(); };
}

/* Vorwärmen (#1507): Bei Rückkehr in den Tab und bei der ersten Eingabe nach einer Pause den Sandbox-Zustand prüfen.
   Ist sie pausiert, wird sie im Hintergrund fortgesetzt, damit der Autor nicht über 40 Sekunden wartet; fehlt sie,
   steht der Hinweis „Neu initialisieren“. Angelegt, gelöscht oder übertragen wird hier nie etwas; höchstens ein Lauf
   je Minute, und nur mit Schlüssel, Zustimmung und offenem Buch. Der Heartbeat (Befehl über den Agent-Server) fehlt:
   Endpunkt und Sitzungsschlüssel sind in `docs/openhands-api-notes.md` nicht belegt (siehe PR zu #1507). */
const GW_WARM_COOL = 60000, GW_WARM_RUHE = 300000;
let GW_WARM_AT = 0, GW_WARM_RUN = null, GW_WARM_LAST = Date.now();
function gwWarmReady(){
  return typeof S !== "undefined" && !!(S && S.book) && typeof ohKey === "function" && !!ohKey()
    && typeof ohConsentOk === "function" && ohConsentOk() && typeof ohSandboxState === "function";
}
function gwWarmNote(text){
  const el = typeof document !== "undefined" && document.getElementById ? document.getElementById("setohcheck") : null;
  if (el) el.textContent = text || "";
}
function gwWarmNoteText(){
  const el = typeof document !== "undefined" && document.getElementById ? document.getElementById("setohcheck") : null;
  return el ? String(el.textContent || "") : "";
}
/* Die Kopfzeile mitziehen (#1487): Das Vorwärmen setzt die Sandbox fort; ohne diesen Schritt bliebe dort
   „Sandbox schläft“ stehen, obwohl sie längst startet oder läuft. */
function gwWarmSync(state){
  if (state && typeof ohAutoSandbox === "function") ohAutoSandbox(state);
}
function gwWarmRun(force){
  if (!gwWarmReady()) return Promise.resolve("");
  const now = Date.now();
  if (!force && now - GW_WARM_AT < GW_WARM_COOL) return Promise.resolve("");
  if (GW_WARM_RUN) return GW_WARM_RUN;
  GW_WARM_AT = now;
  GW_WARM_RUN = (async () => {
    try {
      const anchor = ohAnchorGet(ohSandboxKey());
      if (!anchor || !anchor.sandbox_id) return "";
      const st = (await ohSandboxState(anchor)).state;
      if (st === "paused"){
        gwWarmNote("Sandbox wird vorbereitet …");
        gwWarmSync("starting");
        try {
          const rr = await ohSandboxResume(anchor.sandbox_id);
          gwWarmNote("Sandbox ist bereit.");
          gwWarmSync(rr && rr.state === "running" ? "running" : "starting");
        } catch (e) {
          /* Kein Rückschreiben auf „pausiert“: Lief parallel das automatische Wecken, ist die Sandbox
             womöglich schon unterwegs, und die Lampe darf das nicht überschreiben. */
          gwWarmNote("Sandbox vorbereiten fehlgeschlagen; sie wird beim Senden fortgesetzt.");
        }
      } else if (st === "missing"){
        gwWarmSync("missing");
        gwWarmNote("Sandbox fehlt – in den Einstellungen „Sandbox anlegen“ (nennt Bibliothek, Buch, Repository, Branch und Kosten); von selbst wird nichts angelegt.");
      } else gwWarmSync(st);
      /* #1820: Rückkehr nach einer Pause – auch der Stand im Arbeitsordner wird nachgelesen, nicht nur die
         Sandbox geweckt. Kein Modellaufruf; das Ergebnis steht neben dem Sandbox-Hinweis. */
      const abgleich = await ohAnkerRepoNeu(anchor, {force:true, branch:(S.book && S.book.branch) || ""}).catch(() => "");
      if (abgleich){ const alt0 = gwWarmNoteText(); gwWarmNote((alt0 ? alt0 + " " : "") + abgleich.trim()); }
      return st;
    } catch (e) { return ""; }
    finally { GW_WARM_RUN = null; }
  })();
  return GW_WARM_RUN;
}
if (typeof document !== "undefined" && document.addEventListener){
  document.addEventListener("visibilitychange", () => {
    if (document.hidden){ GW_WARM_LAST = Date.now(); return; }
    gwWarmRun();
  });
  ["pointerdown", "keydown"].forEach(t => document.addEventListener(t, () => {
    const now = Date.now(), afterPause = now - GW_WARM_LAST > GW_WARM_RUHE;
    GW_WARM_LAST = now;
    if (afterPause) gwWarmRun();
  }, {passive:true}));
}

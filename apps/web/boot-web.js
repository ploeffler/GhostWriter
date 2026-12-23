if (typeof gwDesignStart === "function") gwDesignStart();   // #1448: lokale Designwahl und Helligkeit vor dem ersten Rendern anwenden
if (typeof gwDichteStart === "function") gwDichteStart();   // #1450: Gerätewert vor dem ersten Rendern anwenden
S.mcp = null; S.sample = typeof gwSofortSample === "function" && typeof gwSofortBereit === "function" && gwSofortBereit() ? gwSofortSample : null; S.ready = true;   // kein Konnektor; „Sofort“ antwortet über die eingeschalteten Dienste (#1870), sonst nennen die Ansichten den Grund
if (typeof sitzungStart === "function") sitzungStart();   // #1460: Frist ab letzter Bedienung, Prüfung bei der Rückkehr, Abschirmen beim Ablauf; bei 401 und abgelaufenem Token zur Anmeldung
if (typeof fortschrittStart === "function") fortschrittStart();   // #1395: Fortschrittsseite und Release-Karte nur für Peter
document.addEventListener("submit", async ev => {
  if (ev.target.id !== "fToken") return;
  ev.preventDefault();
  const v = $("tokenIn").value.trim();
  if (!v) return;
  store.set(TOKEN_KEY, v);
  try { const who = await GW_PORTS.git.me(); S.login = who || ""; S.msg = null; }
  catch (e) { store.set(TOKEN_KEY, ""); S.msg = {kind:"err", html:esc(errText(e))}; }
  show("connect");
});
document.addEventListener("click", async ev => {
  const f = ev.target.closest && ev.target.closest('[data-act="outbox-flush"]');
  if (f){ ev.preventDefault(); await netProbe(); await GW_PORTS.outbox.flush(); return; }
  const b = ev.target.closest && ev.target.closest('[data-act="logout"]');
  if (!b) return;
  const n = (await OB.all()).length;
  if (n && !confirm(`Es ${n === 1 ? "wartet 1 Änderung" : "warten " + n + " Änderungen"}, die nur auf diesem Gerät liegen und noch nicht hochgeladen sind. Beim Abmelden bleiben sie hier gespeichert, werden aber nur mit dem Konto hochgeladen, unter dem sie entstanden sind. Trotzdem abmelden?`)) return;
  else if (!n && !confirm("Beim Abmelden werden der Token und der Offline-Bestand (zuletzt gelesene Buchtexte) dieses Kontos von diesem Gerät gelöscht. Die Namen der bekannten Repositories bleiben gespeichert und erscheinen nach der Anmeldung mit demselben Konto wieder; löschen kannst du sie danach unter „Konten“ mit „Entfernen“. Weitere Konten bleiben auf diesem Gerät. Abmelden?")) return;
  ev.preventDefault();
  const cur = typeof accActiveId === "function" ? accActiveId() : 0;
  if (cur){ if (!await accRemove(cur, {keepRepos:true})) return; }   // Konto, Token und Offline-Bestand entfernen, die Namen der Repositories behalten (#1816); andere Konten (#964) bleiben
  else { GW_PORTS.git.clearAccount(); store.set(TOKEN_KEY, ""); store.set("gw.repo", ""); if (GW_PORTS.snap) await GW_PORTS.snap.clear(); }
  S.login = ""; S.role = null; S.owner = ""; S.lib = null; S.book = null; S.files.clear(); S.msg = null; show("connect");
});
window.addEventListener("online", () => { NET.online = true; netProbe(); });
window.addEventListener("offline", () => { NET.online = false; netProbe(); });
document.addEventListener("visibilitychange", () => { if (!document.hidden && NET.github !== true) netProbe(); });
OB.all().catch(() => []).then(async a => { const view = typeof wizNeeded === "function" && wizNeeded((a || []).length) ? "wizard" : "connect"; await show(view); if (typeof mdlCheckCrash === "function" && mdlCheckCrash()) await show(view); });   // erster Start: Wizard (#745), unterbrochenen Modellstart melden (#840)
/* Cloud-Zustimmung der Bibliothek (#1384): einmal je Repository lesen, sobald eines geöffnet ist, damit ein Lauf
   nicht auf einem leeren SET.aiLib entscheidet. Lesen braucht keine Zustimmung, erst ein Lauf ist Nutzung. */
{ const prev = GW_PORTS.afterRender; GW_PORTS.afterRender = (name, root) => { if (prev) prev(name, root); if (S.owner && S.repo && typeof ohConsentLoad === "function") ohConsentLoad().catch(() => {}); if (S.owner && S.repo && typeof gwDesignRefresh === "function") gwDesignRefresh().catch(() => {}); if (S.owner && S.repo && typeof ohAutoConnect === "function") ohAutoConnect().catch(() => {}); if (S.owner && S.repo && typeof gwSofortAuffrischen === "function") gwSofortAuffrischen(); }; }   // #1746: wecken direkt nach dem Git-Connect, ein geöffnetes Buch ist nicht nötig
obRender();
netProbe().then(ok => { if (ok) GW_PORTS.outbox.flush(); });

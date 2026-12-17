/* Informationsdichte (#1450): je Gerät „voll“ (bisherige Ansicht) oder „ruhig“. „Ruhig“ blendet
   ausschließlich ergänzende Hilfetexte aus. Status, Kosten, Freigaben, Fehler, Risiken und
   ungesicherte Änderungen bleiben sichtbar. Markiert wird nur die kurze Zulassungsliste unten,
   nie eine gemeinsame Klasse; fokussierbare Elemente und Behälter mit Bedienelementen bleiben frei. */
const GW_DICHTE_KEY = "gw.dichte", GW_DICHTE_VOLL = "voll", GW_DICHTE_RUHIG = "ruhig";
const GW_DICHTE_HILFE = [".gw-hint", ".gw-bs-hint", ".gw-bs-card-note"];
let GW_DICHTE_READY = false;
function gwDichteOn(){
  return store.get(GW_DICHTE_KEY) === GW_DICHTE_RUHIG ? GW_DICHTE_RUHIG : GW_DICHTE_VOLL;
}
function gwDichteApply(v){
  const use = v === GW_DICHTE_RUHIG ? GW_DICHTE_RUHIG : GW_DICHTE_VOLL;
  if (typeof document !== "undefined" && document.documentElement && document.documentElement.setAttribute)
    document.documentElement.setAttribute("data-gw-dichte", use);
  return use;
}
function gwDichteSet(v){
  const use = gwDichteApply(v);
  store.set(GW_DICHTE_KEY, use);
  return use;
}
/* Keine leeren Tabstopps: Bedienelemente und Behälter, die welche enthalten, werden nie markiert. */
function gwDichteFrei(el){
  if (!el || el.nodeType !== 1) return false;
  if (/^(A|BUTTON|INPUT|SELECT|TEXTAREA|SUMMARY|DETAILS|OPTION)$/.test(String(el.tagName || "").toUpperCase())) return false;
  if (el.closest && el.closest(".note.err,.note.warn,[role='alert'],.unsavedbar,.outbox-item,[data-outbox]")) return false;
  if (el.hasAttribute && (el.hasAttribute("tabindex") || el.getAttribute("role") === "button")) return false;
  return !(el.querySelector && el.querySelector("a,button,input,select,textarea,summary,[tabindex]"));
}
function gwDichteMark(root){
  const scope = root && root.querySelectorAll ? root : (typeof document !== "undefined" ? document : null);
  if (!scope) return 0;
  let n = 0;
  GW_DICHTE_HILFE.forEach(sel => Array.prototype.forEach.call(scope.querySelectorAll(sel), el => {
    if (!gwDichteFrei(el)) return;
    el.setAttribute("data-gw-hilfe", "1");
    n++;
  }));
  return n;
}
function gwDichteWatch(){
  if (typeof MutationObserver !== "function" || typeof document === "undefined" || !document.body) return;
  new MutationObserver(ms => ms.forEach(m => Array.prototype.forEach.call(m.addedNodes || [], n => {
    if (!n || n.nodeType !== 1) return;
    gwDichteMark(n);
    GW_DICHTE_HILFE.forEach(sel => { if (n.matches && n.matches(sel) && gwDichteFrei(n)) n.setAttribute("data-gw-hilfe", "1"); });
  }))).observe(document.body, {childList:true, subtree:true});
}
function gwDichteStart(){
  gwDichteApply(gwDichteOn());
  if (GW_DICHTE_READY) return;
  GW_DICHTE_READY = true;
  gwDichteMark();
  gwDichteWatch();
  if (typeof GW_PORTS !== "undefined" && GW_PORTS){
    const prev = GW_PORTS.afterRender;
    GW_PORTS.afterRender = (name, root) => { if (prev) prev(name, root); gwDichteMark(root); };
  }
  if (typeof document !== "undefined" && document.addEventListener)
    document.addEventListener("change", ev => {
      const el = ev.target && ev.target.closest ? ev.target.closest('[data-act="gw-dichte"]') : null;
      if (el) gwDichteSet(el.value);
    });
}
/* Einstellungszeile (#1450), fertig für die Einhängung in einstellungen-web.js. */
function gwDichteEinstellungHtml(){
  const cur = gwDichteOn();
  const row = (v, t, d) => `<label style="display:flex;gap:8px;align-items:flex-start;font-size:var(--font-14)"><input type="radio" name="gw-dichte" value="${v}" data-act="gw-dichte" ${cur === v ? "checked" : ""}><span><b>${t}</b><div class="dim">${d}</div></span></label>`;
  return `<section class="card" data-gw-dichte-einstellung="1"><b>Informationsdichte</b>`
    + `<p class="dim" style="margin:6px 0">Gilt nur auf diesem Gerät. „Ruhig“ blendet ergänzende Hilfetexte aus; Status, Kosten, Freigaben, Fehler, Risiken und ungesicherte Änderungen bleiben sichtbar.</p>`
    + row(GW_DICHTE_VOLL, "Voll", "Alle Hilfetexte und Erläuterungen.")
    + row(GW_DICHTE_RUHIG, "Ruhig", "Nur die Bedienung; ergänzende Hilfetexte entfallen.")
    + `</section>`;
}

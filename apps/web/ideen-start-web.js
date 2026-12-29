/* ---------- Startkarte „Deine Idee“ im Bücherregal (#1680, Q609) ----------
   Einstieg ohne Einrichtung: Oben im Bücherregal steht ein Ideenfeld. „Buch beginnen“ öffnet denselben Ablauf wie „Neues Buch“ (buch-anlegen-web.js),
   der Arbeitstitel ist aus den ersten Wörtern der Idee vorbelegt, die Idee wird beim Anlegen als ideen/start.md abgelegt. Mehr Angaben braucht es nicht;
   Erzählstimme, KI-Dienst und Freigabestufe kommen erst, wenn sie gebraucht werden. Ohne Schreibrecht prüft das Anlegen selbst und meldet es. */
const IDEE_START_T = {
  de:{h:"Neues Buch beginnen", p:"Schreib auf, worum es gehen soll. Alles Weitere klärt sich unterwegs.", ph:"Meine Idee …", go:"Buch beginnen", empty:"Schreib zuerst ein paar Worte zu deiner Idee."},
  en:{h:"Start a new book", p:"Write down what it should be about. Everything else can wait.", ph:"My idea …", go:"Start the book", empty:"Write a few words about your idea first."}
};
function ideenKarteHtml(){
  const t = IDEE_START_T[ideeLang()];
  return `<div class="gw-ideestart" data-idee-start style="margin:0 0 14px;padding:14px 16px;border:0.5px solid var(--border);border-radius:var(--radius);background:var(--surface-2)">`
    + `<b style="font-size:var(--font-16)">${esc(t.h)}</b><p class="dim" style="margin:4px 0 8px">${esc(t.p)}</p>`
    + `<textarea class="in" id="gw-idea-start" rows="3" style="width:100%" placeholder="${esc(t.ph)}" aria-label="${esc(t.h)}"></textarea>`
    + `<div class="row" style="margin-top:8px"><button class="btn pri" type="button" id="gw-idea-go">${esc(t.go)}</button> <span class="dim" id="gw-idea-hint" role="status"></span></div></div>`;
}
function ideenKarteStart(card){
  const area = card.querySelector("#gw-idea-start"), hint = card.querySelector("#gw-idea-hint");
  card.querySelector("#gw-idea-go").addEventListener("click", () => {
    const idea = String(area.value || "").trim();
    if (!idea){ hint.textContent = IDEE_START_T[ideeLang()].empty; area.focus(); return; }
    return bookCreateOpen({idea, working_title:bookIdeaTitle(idea)});
  });
}
function ideenKarte(root){
  if (!root || !root.querySelector || root.querySelector("[data-idee-start]")) return;
  const frame = root.id === "gw-regal" ? root : root.querySelector("#gw-regal"); if (!frame) return;
  const holder = document.createElement("div"); holder.innerHTML = ideenKarteHtml();
  const card = holder.firstElementChild, head = frame.querySelector("[data-gw-head]");
  if (head && head.parentNode) head.parentNode.insertBefore(card, head.nextSibling); else frame.insertBefore(card, frame.firstChild);
  ideenKarteStart(card);
}
{ const prev = GW_PORTS.afterRender; GW_PORTS.afterRender = (name, root) => { if (prev) prev(name, root); if (name === "buecherregal") ideenKarte(root); }; }

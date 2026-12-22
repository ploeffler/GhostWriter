/* #1580 (Q394): Baustein „Gesprächssicherung und Buch-Gespräch“ auf jeder Buchseite.
   Zugeklappt bleibt eine Zeile mit Zahl der offenen Sicherungen und Gesprächsstand, aufgeklappt stehen die
   Sicherungen aus #1575 (`chatBackupHint()`) und darunter der Weg zum vorhandenen Chat (`s17-claude-chat.js`),
   der schon mit dem Kontext der Seite arbeitet. Kein eigener Anker und keine neue Dauerkonversation (#1581);
   ausgeführt wird nur nach Klick. Unter 700 px öffnet die aufgeklappte Fassung als Vollbild-Ebene
   (buch-baustein.css).
   #1753 (Q474): Die Web-App hat keinen Chat (`GW_PORTS.noChat`, #662). Dort zeigt der Baustein nur die offenen
   Sicherungen, ohne Abschnitt „Buch-Gespräch“, ohne Knopf „Gespräch öffnen“ und ohne Gesprächsstand in der
   Kopfzeile; ohne offene Sicherung erscheint er gar nicht. Ein Chatfeld, das nicht senden kann, gibt es nicht. */
const BB_SEITEN = ["projektuebersicht", "kapitelansicht", "abschnitt-bearbeiten", "figur-bearbeiten", "figuren",
  "hinweisdurchsicht", "zeitleiste", "daten", "rueckgabe"];
const BB_KONTEXT = {"projektuebersicht":"dem ganzen Buch", "kapitelansicht":"diesem Kapitel", "abschnitt-bearbeiten":"diesem Abschnitt",
  "figur-bearbeiten":"dieser Figur", figuren:"der Figurenliste", hinweisdurchsicht:"der Hinweisdurchsicht",
  zeitleiste:"der Zeitleiste", daten:"den Buchdaten", rueckgabe:"der Rückgabe"};
function bbTitel(mitChat){ return mitChat ? "Gesprächssicherung und Buch-Gespräch" : "Gesprächssicherungen"; }
function bbKopf(zahl, nachrichten, mitChat){
  const s = zahl ? `${zahl} offene ${zahl === 1 ? "Sicherung" : "Sicherungen"}` : "keine offene Sicherung";
  if (mitChat === false) return s;
  const n = nachrichten ? `${nachrichten} ${nachrichten === 1 ? "Nachricht" : "Nachrichten"} im Gespräch` : "Gespräch noch nicht begonnen";
  return s + " · " + n;
}
function bbKontext(seite){ return "Das Gespräch arbeitet mit " + (BB_KONTEXT[seite] || "diesem Buch") + "."; }
function bbChatHtml(){ return `<button class="btn" type="button" data-act="bbchat">Gespräch öffnen</button>`; }
function bbHtml(seite, o){
  o = o || {};
  const chat = o.chat !== false;
  return `<summary><b>${bbTitel(chat)}</b> <span class="dim" data-bb="kopf">${esc(o.kopf || bbKopf(0, 0, chat))}</span></summary>`
    + `<div class="gw-bb-body"><div class="gw-bb-sec" data-bb="sicherungen"></div>`
    + (chat ? `<div class="gw-bb-sec" data-bb="chat"><b>Buch-Gespräch</b><p class="dim" style="margin:2px 0 6px">${esc(bbKontext(seite))}</p>${bbChatHtml()}</div>` : BB_WEB_HINWEIS)
    + `</div>`;
}
const BB_LEER = `<p class="dim" data-bb="leer">Keine Gesprächssicherung offen. Sicherungen entstehen, wenn ein Gespräch gesichert wird; übernommen wird im Chat mit „Session übernehmen“.</p>`;
const BB_WEB_HINWEIS = `<div class="gw-bb-sec" data-bb="ohnechat"><p class="dim" style="margin:0">Übernehmen geht nur im Chat der Claude-App. Hier siehst du nur, was offen ist; verwerfen kannst du eine Sicherung im Reiter „Rückgabe“.</p></div>`;
function bbZahl(box){
  const el = box && box.querySelector ? box.querySelector("#gw-chatbak") : null;
  return el && el.querySelectorAll ? el.querySelectorAll("li[data-pr]").length : 0;
}
function bbNachrichten(){ return typeof S !== "undefined" && S && Array.isArray(S.chat) ? S.chat.length : 0; }
async function bbFill(box, root, seite){
  const sec = box.querySelector('[data-bb="sicherungen"]');
  if (sec){
    const alt = root && root.querySelector ? root.querySelector("#gw-chatbak") : null;
    if (alt && alt.parentNode !== sec){ sec.innerHTML = ""; sec.appendChild(alt); }
    else if (!sec.querySelector("#gw-chatbak")){
      let html = "";
      try { html = await chatBackupHint(); } catch (e) { html = ""; }
      sec.innerHTML = html || BB_LEER;
    }
  }
  const kopf = box.querySelector('[data-bb="kopf"]');
  if (kopf) kopf.textContent = bbKopf(bbZahl(sec), bbNachrichten(), !GW_PORTS.noChat);
  return box;
}
function bbChatOeffnen(){
  if (typeof document === "undefined") return;
  const aside = document.querySelector ? document.querySelector("aside.claude") : null;
  if (aside && aside.scrollIntoView) aside.scrollIntoView({block:"nearest"});
  const feld = document.getElementById ? document.getElementById("askIn") : null;
  if (feld && feld.focus) feld.focus();
}
function bbInsert(name, root){
  if (BB_SEITEN.indexOf(name) < 0 || !root || typeof document === "undefined" || !document.createElement) return null;
  const ohneChat = !!GW_PORTS.noChat;
  const alt = root.querySelector ? root.querySelector(".gw-bb") : null;
  if (alt && alt.remove) alt.remove();
  const box = document.createElement("details");
  box.className = "gw-bb";
  box.open = false;
  if (ohneChat) box.hidden = true;   // #1753: erst zeigen, wenn wirklich eine Sicherung offen ist
  box.innerHTML = bbHtml(name, {chat: !ohneChat});
  if (root.insertBefore && root.firstChild) root.insertBefore(box, root.firstChild); else if (root.appendChild) root.appendChild(box);
  const btn = box.querySelector ? box.querySelector('[data-act="bbchat"]') : null;
  if (btn && btn.addEventListener) btn.addEventListener("click", bbChatOeffnen);
  bbFill(box, root, name).then(() => {
    if (!ohneChat) return;
    const sec = box.querySelector ? box.querySelector('[data-bb="sicherungen"]') : null;
    if (bbZahl(sec)) box.hidden = false; else if (box.remove) box.remove();
  }).catch(() => { if (ohneChat && box.remove) box.remove(); });
  return box;
}
{ const prev = GW_PORTS.afterRender;
  GW_PORTS.afterRender = (name, root) => { if (prev) prev(name, root); bbInsert(name, root); };
}

/* Kapitel-Schlagworte (#1489): erklärt die vier Farben über der Abschnittsliste und an den Abschnitten.
   Die Tags selbst kommen aus der Vorlage „kapitelansicht“ (ghostwriter-ui); hier werden nur Titel,
   Screenreader-Namen und eine sichtbare Farbzeile ergänzt. */
const KAPITEL_TAG_INFO = {
  anek: {
    de:{name:"Anekdote", color:"neutral", what:"Platzhalter-Anekdote im Text. Hier fehlt eine Anekdote oder sie ist vorgemerkt.", one:"offener Anekdoten-Platzhalter", many:"offene Anekdoten-Platzhalter"},
    en:{name:"Anecdote", color:"neutral", what:"Placeholder for an anecdote in the text. An anecdote is missing here or has been planned.", one:"open anecdote placeholder", many:"open anecdote placeholders"}
  },
  quelle: {
    de:{name:"Quelle", color:"gelb", what:"Quelle prüfen. Eine Aussage braucht einen Beleg; gelb ist ein offener Prüfpunkt, kein Fehler.", one:"offene Quellenprüfung", many:"offene Quellenprüfungen"},
    en:{name:"Source", color:"yellow", what:"Check the source. A claim needs evidence; yellow marks an open check, not an error.", one:"open source check", many:"open source checks"}
  },
  med: {
    de:{name:"Medizin", color:"rot", what:"Medizin prüfen. Eine medizinische Aussage braucht eine fachliche Prüfung; rot heißt hohe Aufmerksamkeit.", one:"offene Medizinprüfung", many:"offene Medizinprüfungen"},
    en:{name:"Medicine", color:"red", what:"Check the medicine. A medical claim needs expert review; red means high attention.", one:"open medicine check", many:"open medicine checks"}
  },
  recht: {
    de:{name:"Recht", color:"orange", what:"Recht prüfen. Eine rechtliche Aussage braucht eine juristische Einschätzung; orange heißt besondere Sorgfalt.", one:"offene Rechtsprüfung", many:"offene Rechtsprüfungen"},
    en:{name:"Law", color:"orange", what:"Check the law. A legal claim needs a legal assessment; orange means extra care.", one:"open legal check", many:"open legal checks"}
  }
};
function kapitelTagsLang(){ return String((S.cfg && S.cfg.project && S.cfg.project.language) || "de").toLowerCase().startsWith("en") ? "en" : "de"; }
function kapitelTagType(cls){
  const c = String(cls || "").split(/\s+/);
  return c.includes("anek") ? "anek" : c.includes("med") ? "med" : c.includes("recht") ? "recht" : "quelle";
}
function kapitelTagInfo(type, count, lang){
  const t = KAPITEL_TAG_INFO[type] || KAPITEL_TAG_INFO.quelle, l = t[lang === "en" ? "en" : "de"], n = Math.max(0, Number(count) || 0);
  if (!n) return {name:l.name, title:`${l.name}: ${l.what} Farbe: ${l.color}.`, color:l.color};
  const what = n === 1 ? l.one : l.many;
  return {name:l.name, title:`${n} ${what}. ${l.what} Farbe: ${l.color}.`, color:l.color};
}
function kapitelTagsApply(root){
  const box = root && root.querySelector ? root.querySelector("#gw-seclabel") : null;
  if (!box || box.dataset.gwTagHelp) return;
  box.dataset.gwTagHelp = "1";
  const lang = kapitelTagsLang();
  box.querySelectorAll(".gw-tag").forEach(tag => {
    const info = kapitelTagInfo(kapitelTagType(tag.className), 0, lang);
    tag.setAttribute("title", info.title);
    tag.setAttribute("aria-label", info.title);
    tag.setAttribute("tabindex", "0");
    tag.setAttribute("role", "note");
  });
  const legend = document.createElement("p");
  legend.className = "gw-tag-legend";
  legend.textContent = lang === "en"
    ? "Colours: anecdote neutral · source yellow · medicine red · law orange"
    : "Farben: Anekdote neutral · Quelle gelb · Medizin rot · Recht orange";
  box.insertAdjacentElement("afterend", legend);
  root.querySelectorAll(".gw-row .gw-tags .gw-tag").forEach(tag => {
    const n = Number((String(tag.textContent).match(/×(\d+)/) || [])[1]) || 1;
    const info = kapitelTagInfo(kapitelTagType(tag.className), n, lang);
    tag.setAttribute("title", info.title);
    tag.setAttribute("aria-label", info.title);
    tag.setAttribute("tabindex", "0");
    tag.setAttribute("role", "note");
  });
}
{ const prev = GW_PORTS.afterRender; GW_PORTS.afterRender = (name, root) => { if (prev) prev(name, root); if (name === "kapitelansicht") kapitelTagsApply(root); }; }

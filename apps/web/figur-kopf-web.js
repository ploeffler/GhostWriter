/* Figurenkopf (#1494, Q362): Foto und „kommt vor in“ als Chips nach Kapiteln.
   Das Profilbild wächst auf 144 px (figuren.css), die Vorkommen erscheinen nach Kapiteln gruppiert;
   jeder Chip nennt den Abschnittsnamen, die Nummer steht im Tooltip, der Klick öffnet den Abschnitt. */
function figurKopfGroups(id, struct){
  const out = [];
  (struct || []).forEach((c, ci) => {
    const secs = [];
    (c.sections || []).forEach((s, si) => {
      const f = cached(s.path); if (!f) return;
      const used = front(f.text).characters || [];
      if (used.indexOf(id) >= 0) secs.push({id:s.id, no:`${ci + 1}.${si + 1}`, title:s.title || `Abschnitt ${ci + 1}.${si + 1}`});
    });
    if (secs.length) out.push({title:`Kapitel ${ci + 1}${c.title ? " · " + c.title : ""}`, secs});
  });
  return out;
}

function figurKopfHtml(groups){
  const head = '<span class="gw-figur-vork-lbl">kommt vor in</span>';
  if (!groups.length) return `<div class="gw-figur-vork">${head} <span class="dim">noch nirgends</span></div>`;
  return `<div class="gw-figur-vork">${head}` + groups.map(g =>
    `<div class="gw-figur-vork-g"><span class="gw-figur-vork-h">${esc(g.title)}</span><span class="gw-figur-vork-row">`
    + g.secs.map(s => `<a class="gw-figur-chip" href="#" data-sec="${esc(s.id)}" title="${esc(s.no)}" aria-label="${esc(s.title + ", Abschnitt " + s.no + ", öffnen")}">${esc(s.title)}</a>`).join("")
    + "</span></div>").join("") + "</div>";
}

/* Kopf der Figurenseite: Bildklasse setzen und die alte Zeile „kommt vor in: 1.1, …“ durch die Chips ersetzen. */
function figurKopf(root){
  const box = root && root.querySelector ? root.querySelector("#gw-figur") : null;
  if (!box || !box.dataset || !box.dataset.id) return;
  const fig = box.querySelector("figure");
  if (fig) fig.classList.add("gw-figur-bild");
  const old = [...box.querySelectorAll("div")].find(d => !d.children.length && /^kommt vor in/.test((d.textContent || "").trim()));
  if (!old) return;
  const wrap = document.createElement("div");
  wrap.dataset.kopf = "1";
  wrap.innerHTML = figurKopfHtml(figurKopfGroups(String(box.dataset.id), chapters()));
  wrap.addEventListener("click", ev => {
    const a = ev.target.closest && ev.target.closest("[data-sec]");
    if (!a || typeof act !== "function") return;
    ev.preventDefault();
    act({action:"view.section", data:{section_id:a.dataset.sec}, text:"Abschnitt öffnen"});
  });
  old.replaceWith(wrap);
}

{ const prev = GW_PORTS.afterRender; GW_PORTS.afterRender = (name, root) => {
    if (prev) prev(name, root);
    if (name === "figur-bearbeiten") { try { figurKopf(root); } catch (e) {} }
  }; }

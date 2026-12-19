/* EasyMDE ist der Standard, Milkdown ein optionaler Modus (#1155); ?editor=text nutzt das einfache Textfeld.
   Speichern und Freigaben bleiben bei GhostWriter. Keine eigenen Entwürfe im localStorage. */
const GW_EDITOR_KEY = "gw.editor", GW_EDITOR_MODES = ["easymde", "milkdown", "text"];
function editorMode(){
  const q = new URLSearchParams(location.search).get("editor");
  if (GW_EDITOR_MODES.includes(q)) return q;                         // Direktlink hat Vorrang, wird nicht gespeichert
  const v = typeof store !== "undefined" ? store.get(GW_EDITOR_KEY) : null;
  return GW_EDITOR_MODES.includes(v) ? v : "easymde";
}
const GW_EDITOR = {mode:editorMode(), enabled:editorMode() !== "text", assets:null, active:null, field:null};
function editorSyncMode(){
  const mode = editorMode();
  if (mode !== GW_EDITOR.mode){ GW_EDITOR.mode = mode; GW_EDITOR.assets = null; }
  GW_EDITOR.enabled = mode !== "text";
}
function editorAssets(){
  if (GW_EDITOR.assets) return GW_EDITOR.assets;
  if (GW_EDITOR.mode === "milkdown") return (GW_EDITOR.assets = milkdownAssets());
  const css = document.createElement("link"); css.rel = "stylesheet"; css.href = "vendor/easymde.min.css"; document.head.appendChild(css);
  const script = src => new Promise((resolve, reject) => {
    const s = document.createElement("script"); s.src = src; s.onload = resolve; s.onerror = () => reject(new Error("Editor-Datei nicht verfügbar")); document.head.appendChild(s);
  });
  GW_EDITOR.assets = script("vendor/purify.min.js").then(() => script("vendor/easymde.min.js"));
  return GW_EDITOR.assets;
}
function editorRelease(){
  if (typeof frmEdSchliessen === "function") frmEdSchliessen();   // Panel der Formulierungshilfe gehört zum Abschnitt
  const a = GW_EDITOR.active;
  if (a){ if (a.observer) a.observer.disconnect(); if (a.bsOff) a.bsOff(); if (a.markOff) a.markOff(); if (a.destroy) a.destroy(); else if (a.editor) a.editor.toTextArea(); if (a.note) a.note.remove(); if (a.toolbar) a.toolbar.remove(); }
  GW_EDITOR.active = null; GW_EDITOR.field = null;
}
/* „+ Baustein“ (#792) erst, wenn der Katalog der Plugins gelesen ist; die Leiste selbst wartet nie auf das Netz (#1585). */
function editorBaustein(host, action){
  const b = document.createElement("button"); b.type = "button"; b.className = "gw-editor-tool gw-bs-btn";
  b.textContent = "+ Baustein"; b.title = "Baustein aus den eingeschalteten Plugins einfügen";
  b.addEventListener("click", action); host.appendChild(b); return b;
}
function editorLabel(area){
  const l = area.labels && area.labels[0];
  return ((l && l.textContent) || area.getAttribute("aria-label") || "Manuskript").trim() || "Manuskript";
}
function editorPreview(markdown){
  // Kein fremdes Bild laden; GhostWriter-Bildverweise bleiben im Manuskript unverändert.
  const safe = window.DOMPurify.sanitize(window.EasyMDE.prototype.markdown.call({options:{}}, markdown), {
    ALLOWED_TAGS:["p", "br", "strong", "em", "del", "blockquote", "ul", "ol", "li", "h1", "h2", "h3", "h4", "h5", "h6", "hr", "pre", "code", "a", "table", "thead", "tbody", "tr", "th", "td"],
    ALLOWED_ATTR:["href", "title"], ALLOW_DATA_ATTR:false
  });
  const view = document.createElement("template"); view.innerHTML = safe;
  view.content.querySelectorAll("a[href]").forEach(a => { a.target = "_blank"; a.rel = "noopener noreferrer"; });
  return view.innerHTML;
}
async function editorAttach(name, root){
  editorRelease();
  editorSyncMode();
  if (name !== "abschnitt-bearbeiten") return;
  const area = root.querySelector("#gw-ms"); if (!area) return;
  const initial = area.value, label = editorLabel(area);
  area.setAttribute("aria-label", label);   // #1501: sichtbare Manuskript-Beschriftung entfällt, der Name bleibt
  GW_EDITOR.field = {area, initial};
  if (!GW_EDITOR.enabled) return;
  try { await editorAssets(); } catch (_) {
    if (area.isConnected){ const n = document.createElement("p"); n.textContent = "Editor nicht verfügbar; das normale Textfeld bleibt benutzbar."; area.before(n); }
    return;
  }
  if (!area.isConnected || GW_EDITOR.active) return; // inzwischen in einen anderen Abschnitt gewechselt
  if (GW_EDITOR.mode === "milkdown"){
    let md, toolbar = null;
    try {
      md = await milkdownCreate(area);
      md.host.setAttribute("aria-label", label);
      toolbar = typeof gwMdToolbar === "function" ? gwMdToolbar(md) : null;   // Leiste für Markdown (#1307), sofort und ohne Netzwarten
      if (toolbar){ md.host.before(toolbar); md.gui.toolbar = toolbar; }
      if (toolbar && typeof frmEdKnopf === "function") frmEdKnopf(toolbar, md);   // Formulierungshilfe (#1366, Q410)
      let locked;
      const syncLock = () => {
        const next = area.disabled || area.readOnly || !!area.closest(".locked") ||
          (typeof roleWhy === "function" && !!roleWhy("section.update"));
        if (next === locked) return; locked = next; md.setReadOnly(next); md.host.setAttribute("aria-readonly", next ? "true" : "false");
        if (md.gui.toolbar) md.gui.toolbar.querySelectorAll("button, select").forEach(b => { b.disabled = next; });
        if (typeof markBarUpdate === "function") markBarUpdate(md);
      };
      const observer = new MutationObserver(syncLock); observer.observe(root, {subtree:true, attributes:true, attributeFilter:["disabled", "readonly", "class"]});
      GW_EDITOR.active = {area, initial, editor:md, observer, destroy:md.destroy, toolbar,
        markOff:typeof markAttach === "function" ? markAttach(md) : null}; syncLock();
      if (toolbar && typeof bsTool === "function"){
        Promise.resolve().then(() => bsTool()).then(bs => {
          if (!bs || !toolbar.isConnected || !GW_EDITOR.active || GW_EDITOR.active.editor !== md) return;
          const b = editorBaustein(toolbar, () => bs.action(md)); if (locked) b.disabled = true;
          const off = typeof bsAttach === "function" ? bsAttach(md) : null;
          if (off && GW_EDITOR.active && GW_EDITOR.active.editor === md) GW_EDITOR.active.bsOff = off;
        }).catch(() => {});
      }
    } catch (e) {
      if (toolbar) toolbar.remove();
      if (md) md.destroy();
      area.hidden = false; const n = document.createElement("p");
      n.textContent = e && /^Milkdown/.test(e.message) ? e.message : "Milkdown nicht verfügbar; das normale Textfeld bleibt benutzbar."; area.before(n);
    }
    return;
  }
  const E = window.EasyMDE;
  const tools = [["bold", E.toggleBold, "Fett"], ["italic", E.toggleItalic, "Kursiv"],
    ["unordered-list", E.toggleUnorderedList, "Liste"], ["preview", E.togglePreview, "Vorschau"],
    ["fullscreen", E.toggleFullScreen, "Vollbild"]];
  const editor = new E({element:area, forceSync:true, autoDownloadFontAwesome:false, spellChecker:false,
    autosave:{enabled:false}, status:false, uploadImage:false, minHeight:"320px", tabSize:2,
    toolbar:tools.map(([name, action, title]) => ({name, action, className:"gw-editor-tool", title, icon:title})),
    previewRender:editorPreview});
  if (typeof frmEdKnopf === "function") frmEdKnopf(editor.gui.toolbar, editor);   // Formulierungshilfe (#1366, Q410)
  const note = document.createElement("p"); note.className = "dim gw-editor-note";
  note.textContent = "Markdown-Quelltext · Syntaxzeichen dezent; Überschriften in Textgröße. „Vorschau“ zeigt formatierten Text (ohne Bilder, kein Buchsatz).";
  editor.codemirror.getWrapperElement().parentNode.before(note);
  const input = editor.codemirror.getInputField && editor.codemirror.getInputField();
  if (input) input.setAttribute("aria-label", label);
  let syncing = false;
  editor.codemirror.on("change", () => {
    if (syncing) return; area.value = editor.value(); area.dispatchEvent(new Event("input", {bubbles:true}));
  });
  area.addEventListener("input", () => {
    if (area.value !== editor.value()){ syncing = true; editor.value(area.value); syncing = false; }
  });
  let locked;
  const syncLock = () => {
    const next = area.disabled || area.readOnly || !!area.closest(".locked") ||
      (typeof roleWhy === "function" && !!roleWhy("section.update"));
    if (next === locked) return; locked = next; editor.codemirror.setOption("readOnly", next ? "nocursor" : false);
    editor.gui.toolbar.querySelectorAll("button").forEach(b => { b.disabled = next; });
    if (typeof markBarUpdate === "function") markBarUpdate(editor);   // Leiste für die Auswahl (#756)
  };
  const observer = new MutationObserver(syncLock); observer.observe(root, {subtree:true, attributes:true, attributeFilter:["disabled", "readonly", "class"]});
  GW_EDITOR.active = {area, initial, editor, observer, note,
    markOff:typeof markAttach === "function" ? markAttach(editor) : null}; syncLock();
  if (typeof bsTool === "function"){
    Promise.resolve().then(() => bsTool()).then(bs => {
      if (!bs || !editor.gui || !editor.gui.toolbar || !GW_EDITOR.active || GW_EDITOR.active.editor !== editor) return;
      const b = editorBaustein(editor.gui.toolbar, () => bs.action(editor)); if (locked) b.disabled = true;
      const off = typeof bsAttach === "function" ? bsAttach(editor) : null;
      if (off && GW_EDITOR.active && GW_EDITOR.active.editor === editor) GW_EDITOR.active.bsOff = off;
    }).catch(() => {});
  }
}
{ const previous = GW_PORTS.afterRender; GW_PORTS.afterRender = (name, root) => {
  if (previous) previous(name, root); editorAttach(name, root);
}; }

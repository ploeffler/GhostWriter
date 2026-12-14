/* Milkdown als optionaler Editor-Modus (#1154, Grundlage). Markdown bleibt kanonisch:
   Der Editor schreibt laufend in das vorhandene Textfeld; Speichern, Outbox und Freigaben bleiben unverändert.
   Kein CDN: Bundle und Lizenz liegen unter vendor/. */
const GW_MILKDOWN = {assets:null};
function milkdownAssets(){
  if (GW_MILKDOWN.assets) return GW_MILKDOWN.assets;
  const css = document.createElement("link"); css.rel = "stylesheet"; css.href = "vendor/milkdown.css"; document.head.appendChild(css);
  const script = src => new Promise((resolve, reject) => {
    const s = document.createElement("script"); s.src = src; s.onload = resolve; s.onerror = () => reject(new Error("Milkdown-Datei nicht verfügbar")); document.head.appendChild(s);
  });
  GW_MILKDOWN.assets = script("vendor/milkdown.min.js");
  return GW_MILKDOWN.assets;
}
function milkdownValue(editor){
  const api = window.GWMilkdown;
  return api && editor ? api.getMarkdown(editor) : "";
}
async function milkdownCreate(area){
  await milkdownAssets();
  const api = window.GWMilkdown;
  if (!api || !api.Editor) throw new Error("Milkdown ist nicht geladen.");
  const host = document.createElement("div"); host.className = "gw-milkdown"; host.id = "gw-milkdown";
  area.hidden = true; area.after(host);
  let editor;
  try {
    editor = await api.Editor.make()
      .config(ctx => {
        ctx.set(api.rootCtx, host);
        ctx.set(api.defaultValueCtx, area.value);
        ctx.set(api.preserveSourceCtx, true);
        ctx.get(api.listenerCtx).markdownUpdated((_ctx, markdown) => {
          area.value = markdown; area.dispatchEvent(new Event("input", {bubbles:true}));
        });
      })
      .use(api.commonmark).use(api.gfm).use(api.listener).use(api.history).use(api.clipboard).use(api.cursor)
      .create();
  } catch (e) {
    area.hidden = false; host.remove(); throw e;
  }
  const initialValue = milkdownValue(editor);
  if (initialValue !== area.value){ area.value = initialValue; area.dispatchEvent(new Event("input", {bubbles:true})); }
  return {
    host, editor,
    value: () => milkdownValue(editor),
    setReadOnly: next => editor.action(ctx => ctx.get(api.editorViewCtx).setProps({editable:() => !next})),
    destroy: () => { area.hidden = false; host.remove(); return editor.destroy(); }
  };
}

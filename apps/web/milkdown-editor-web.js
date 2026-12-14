/* Milkdown als optionaler Editor-Modus (#1154, Grundlage). Markdown bleibt kanonisch:
   Der Editor schreibt laufend in das vorhandene Textfeld; Speichern, Outbox und Freigaben bleiben unverändert.
   Kein CDN: Bundle und Lizenz liegen unter vendor/. */
const GW_MILKDOWN = {assets:null};
/* Block-JSON für spätere Phasen (#1156): {id,type,text,meta,source}. source bleibt exakt,
   damit auch unbekannte Blöcke und versteckte <!-- gw:block … -->-Metadaten unverändert zurückkommen. */
const GW_BLOCK_SCHEMA = {id:"string", type:"string", text:"string", meta:"object", source:"string"};
function gwBlockType(text){
  const t = String(text || "").trimStart();
  if (/^#{1,6}\s/.test(t)) return "heading";
  if (/^(```|~~~)/.test(t)) return "code";
  if (/^:::/.test(t)) return "block";
  if (/^>/.test(t)) return "quote";
  if (/^([-*+]|\d+\.)\s/.test(t)) return "list";
  if (/^!\[[^\]]*\]\(bild:/.test(t)) return "image";
  return "paragraph";
}
function gwBlockMeta(text){
  const m = /^<!--\s*gw:block\s+(\{[\s\S]*\})\s*-->/.exec(String(text || ""));
  if (!m) return {};
  try { const o = JSON.parse(m[1]); return o && typeof o === "object" && !Array.isArray(o) ? o : {}; } catch (e) { return {}; }
}
function gwBlockParse(markdown){
  const src = String(markdown == null ? "" : markdown), lines = src.split("\n"), blocks = [];
  let i = 0;
  while (i < lines.length){
    const start = i;
    while (i < lines.length && lines[i].trim() === "") i++;
    let bodyStart = i;
    let meta = {};
    if (i < lines.length && /^<!--\s*gw:block\s+\{[\s\S]*\}\s*-->$/.test(lines[i].trim())){
      meta = gwBlockMeta(lines[i].trim()); i++;
      while (i < lines.length && lines[i].trim() === "") i++;
      bodyStart = i;
    }
    let fence = "";
    for (; i < lines.length; i++){
      const t = lines[i].trim();
      if (fence){
        if (fence === ":::" ? t === ":::" : t.startsWith(fence)) fence = "";
        continue;
      }
      if (t.startsWith("```") || t.startsWith("~~~")){ fence = t.slice(0, 3); continue; }
      if (t.startsWith(":::") && t !== ":::"){ fence = ":::"; continue; }
      if (t === "") break;
    }
    const bodyEnd = i;
    while (i < lines.length && lines[i].trim() === "") i++;
    const source = lines.slice(start, i).join("\n") + (i < lines.length ? "\n" : "");
    const body = lines.slice(bodyStart, bodyEnd).join("\n");
    blocks.push({id:String(meta.id || "b-" + (blocks.length + 1)), type:String(meta.type || gwBlockType(body)), text:body, meta, source});
  }
  return blocks;
}
function gwBlockSerialize(blocks){
  return (blocks || []).map(b => b && typeof b.source === "string" ? b.source : "").join("");
}
function milkdownRoundtrip(source, markdown){
  const out = !String(source).endsWith("\n") && String(markdown).endsWith("\n") ? String(markdown).slice(0, -1) : String(markdown);
  return {ok:out === String(source), text:out};
}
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
  const source = area.value, trimFinalNewline = !source.endsWith("\n");
  let editor;
  try {
    editor = await api.Editor.make()
      .config(ctx => {
        ctx.set(api.rootCtx, host);
        ctx.set(api.defaultValueCtx, area.value);
        ctx.set(api.preserveSourceCtx, true);
        ctx.get(api.listenerCtx).markdownUpdated((_ctx, markdown) => {
          area.value = trimFinalNewline && markdown.endsWith("\n") ? markdown.slice(0, -1) : markdown;
          area.dispatchEvent(new Event("input", {bubbles:true}));
        });
      })
      .use(api.commonmark).use(api.gfm).use(api.listener).use(api.history).use(api.clipboard).use(api.cursor)
      .create();
  } catch (e) {
    area.hidden = false; host.remove(); throw e;
  }
  const blocks = gwBlockParse(source);
  if (gwBlockSerialize(blocks) !== source){ await editor.destroy(); area.hidden = false; host.remove(); throw new Error("Milkdown-Blockparser verändert den Text; das normale Textfeld bleibt benutzbar."); }
  const initialValue = milkdownValue(editor), check = milkdownRoundtrip(source, initialValue);
  if (!check.ok){ await editor.destroy(); area.hidden = false; host.remove(); throw new Error("Milkdown bewahrt diesen Text nicht unverändert; das normale Textfeld bleibt benutzbar."); }
  if (check.text !== area.value){ area.value = check.text; area.dispatchEvent(new Event("input", {bubbles:true})); }
  const current = () => { const v = milkdownValue(editor); return trimFinalNewline && v.endsWith("\n") ? v.slice(0, -1) : v; };
  return {
    host, editor,
    value: current,
    setReadOnly: next => editor.action(ctx => ctx.get(api.editorViewCtx).setProps({editable:() => !next})),
    destroy: () => { area.hidden = false; host.remove(); return editor.destroy(); }
  };
}

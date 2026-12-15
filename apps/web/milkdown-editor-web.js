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
/* Markdown-Leiste (#1307): Die Leiste schreibt Zeichen in den Text, kein Rich-Text-Modell.
   Alle Funktionen sind rein (Wert und Auswahl hinein, Wert und Auswahl heraus) und im Test nachprüfbar. */
const GW_MD_INLINE = {bold:{open:"**", close:"**", label:"Fett", key:"Strg+B"}, italic:{open:"*", close:"*", label:"Kursiv", key:"Strg+I"}, strike:{open:"~~", close:"~~", label:"Durchgestrichen"}, code:{open:"`", close:"`", label:"Code"}};
const GW_MD_HEADINGS = ["Fließtext", "Überschrift 1", "Überschrift 2", "Überschrift 3"];
const gwMdSpan = (value, from, to) => {
  const v = String(value == null ? "" : value), a = Math.max(0, Math.min(v.length, Number(from) || 0));
  return {v, a, b: Math.max(a, Math.min(v.length, Number(to) || 0))};
};
function gwMdLineRange(value, from, to){
  const {v, a, b} = gwMdSpan(value, from, to);
  const start = v.lastIndexOf("\n", a > 0 ? a - 1 : 0) + 1;
  let end = v.indexOf("\n", b); if (end < 0 || end < start) end = v.length;
  return {v, start, end};
}
function gwMdInline(value, from, to, name){
  const mark = GW_MD_INLINE[name];
  const {v, a, b} = gwMdSpan(value, from, to);
  if (!mark) return {value:v, from:a, to:b};
  const {open, close} = mark, inner = v.slice(a, b), before = v.slice(0, a), after = v.slice(b);
  const inside = inner.length >= open.length + close.length && inner.startsWith(open) && inner.endsWith(close);
  const outside = before.endsWith(open) && after.startsWith(close) && (name !== "italic" || (!before.endsWith(open + open) && !after.startsWith(close + close)));
  if (inside) return {value: before + inner.slice(open.length, inner.length - close.length) + after, from:a, to:b - open.length - close.length};
  if (outside) return {value: before.slice(0, -open.length) + inner + after.slice(close.length), from:a - open.length, to:b - open.length};
  return {value: before + open + inner + close + after, from:a + open.length, to:b + open.length};
}
function gwMdLines(value, from, to, change){
  const {v, start, end} = gwMdLineRange(value, from, to);
  const next = v.slice(start, end).split("\n").map(change).join("\n");
  return {value: v.slice(0, start) + next + v.slice(end), from:start, to:start + next.length};
}
function gwMdHeadingLevel(value, at){
  const {v, start, end} = gwMdLineRange(value, at, at), m = /^(#{1,6})\s/.exec(v.slice(start, end));
  return m ? Math.min(3, m[1].length) : 0;
}
function gwMdHeading(value, from, to, level){
  const lv = Math.max(0, Math.min(3, Number(level) || 0)), want = gwMdHeadingLevel(value, from) === lv ? 0 : lv;
  return gwMdLines(value, from, to, line => (want ? "#".repeat(want) + " " : "") + line.replace(/^#{1,6}\s+/, ""));
}
function gwMdList(value, from, to, kind){
  const re = kind === "ol" ? /^\d+\.\s+/ : /^[-*+]\s+/;
  const {v, start, end} = gwMdLineRange(value, from, to), lines = v.slice(start, end).split("\n");
  const on = lines.every(l => re.test(l)); let n = 0;
  const next = lines.map(l => {
    const bare = l.replace(/^(?:[-*+]|\d+\.)\s+/, "");
    return on ? bare : (kind === "ol" ? (++n) + ". " : "- ") + bare;
  }).join("\n");
  return {value: v.slice(0, start) + next + v.slice(end), from:start, to:start + next.length};
}
function gwMdQuote(value, from, to){
  const {v, start, end} = gwMdLineRange(value, from, to), lines = v.slice(start, end).split("\n");
  const on = lines.every(l => /^>\s?/.test(l));
  const next = lines.map(l => on ? l.replace(/^>\s?/, "") : "> " + l).join("\n");
  return {value: v.slice(0, start) + next + v.slice(end), from:start, to:start + next.length};
}
function gwMdLink(value, from, to){
  const {v, a, b} = gwMdSpan(value, from, to), inner = v.slice(a, b);
  if (inner){
    const ins = "[" + inner + "](url)", urlFrom = a + inner.length + 3;
    return {value: v.slice(0, a) + ins + v.slice(b), from:urlFrom, to:urlFrom + 3};
  }
  const ins = "[Text](url)";
  return {value: v.slice(0, a) + ins + v.slice(b), from:a + 1, to:a + 5};
}
function gwMdRule(value, from, to){
  const {v, a, b} = gwMdSpan(value, from, to), ins = (v.lastIndexOf("\n", a - 1) + 1 === a ? "" : "\n") + "---\n";
  return {value: v.slice(0, a) + ins + v.slice(b), from:a + ins.length, to:a + ins.length};
}
function gwMdCount(text, marker){
  let n = 0, i = 0; while ((i = String(text).indexOf(marker, i)) >= 0){ n++; i += marker.length; } return n;
}
function gwMdState(value, from, to){
  const {v, a, b} = gwMdSpan(value, from, to), inner = v.slice(a, b), before = v.slice(0, a), after = v.slice(b), st = {};
  for (const name of Object.keys(GW_MD_INLINE)){
    const {open, close} = GW_MD_INLINE[name];
    const inside = inner.length >= open.length + close.length && inner.startsWith(open) && inner.endsWith(close);
    const outside = before.endsWith(open) && after.startsWith(close) && (name !== "italic" || (!before.endsWith(open + open) && !after.startsWith(close + close)));
    st[name] = !!(inside || outside);
  }
  const start = gwMdLineRange(v, a, a).start, line = v.slice(start, gwMdLineRange(v, a, a).end), upto = v.slice(start, a);
  for (const name of Object.keys(GW_MD_INLINE)) if (!st[name]){
    const {open} = GW_MD_INLINE[name], text = name === "italic" ? upto.replace(/\*\*/g, "") : upto;
    st[name] = gwMdCount(text, open) % 2 === 1;
  }
  st.heading = gwMdHeadingLevel(v, a); st.ul = /^[-*+]\s+/.test(line); st.ol = /^\d+\.\s+/.test(line); st.quote = /^>\s?/.test(line);
  return st;
}
/* Leiste über dem Text: Knöpfe in fester Reihenfolge, Zustand über aria-pressed, Kürzel Strg+B/I/K. */
function gwMdToolbar(md){
  const bar = document.createElement("div"); bar.className = "editor-toolbar gw-md-toolbar"; bar.setAttribute("role", "toolbar"); bar.setAttribute("aria-label", "Formatierung");
  const cm = md.codemirror, buttons = [];
  const span = () => ({from: cm.indexFromPos(cm.getCursor("from")), to: cm.indexFromPos(cm.getCursor("to"))});
  const run = fn => { const value = cm.getValue(), p = span(), r = fn(value, p.from, p.to); md.edit(r.value, r.from, r.to); };
  const add = (label, title, action, opts) => {
    const b = document.createElement("button"); b.type = "button"; b.className = "gw-md-tool" + (opts && opts.cls ? " " + opts.cls : "");
    b.textContent = label; b.title = title; b.setAttribute("aria-label", title);
    if (opts && opts.pressed !== undefined) b.setAttribute("aria-pressed", "false");
    b.addEventListener("mousedown", ev => ev.preventDefault());
    b.addEventListener("click", () => { action(); sync(); cm.focus(); });
    bar.appendChild(b); buttons.push({el:b, key:opts && opts.key}); return b;
  };
  add("B", "Fett, Strg+B", () => run((v, a, b) => gwMdInline(v, a, b, "bold")), {key:"bold", pressed:true});
  add("I", "Kursiv, Strg+I", () => run((v, a, b) => gwMdInline(v, a, b, "italic")), {key:"italic", pressed:true});
  add("S", "Durchgestrichen", () => run((v, a, b) => gwMdInline(v, a, b, "strike")), {key:"strike", pressed:true});
  const head = document.createElement("select"); head.className = "gw-md-head"; head.id = "gw-md-heading"; head.setAttribute("aria-label", "Überschrift");
  GW_MD_HEADINGS.forEach((label, i) => { const o = document.createElement("option"); o.value = String(i); o.textContent = label; head.appendChild(o); });
  head.addEventListener("change", () => { const lv = Number(head.value) || 0; run((v, a, b) => gwMdHeading(v, a, b, lv)); sync(); cm.focus(); });
  bar.appendChild(head);
  add("•", "Aufzählung", () => run((v, a, b) => gwMdList(v, a, b, "ul")), {key:"ul", pressed:true});
  add("1.", "Nummerierte Liste", () => run((v, a, b) => gwMdList(v, a, b, "ol")), {key:"ol", pressed:true});
  add("❝", "Zitat", () => run((v, a, b) => gwMdQuote(v, a, b)), {key:"quote", pressed:true});
  add("`", "Code", () => run((v, a, b) => gwMdInline(v, a, b, "code")), {key:"code", pressed:true});
  add("Link", "Link, Strg+K", () => run((v, a, b) => gwMdLink(v, a, b)));
  add("—", "Trennlinie", () => run((v, a, b) => gwMdRule(v, a, b)));
  const sync = () => {
    const value = cm.getValue(), p = span(), st = gwMdState(value, p.from, p.to);
    buttons.forEach(({el, key}) => { if (key) el.setAttribute("aria-pressed", st[key] ? "true" : "false"); });
    head.value = String(st.heading);
  };
  cm.on("cursorActivity", sync);
  md.host.addEventListener("keydown", ev => {
    if (!(ev.ctrlKey || ev.metaKey) || ev.altKey) return;
    const k = String(ev.key || "").toLowerCase();
    if (k === "b"){ ev.preventDefault(); run((v, a, b) => gwMdInline(v, a, b, "bold")); }
    else if (k === "i"){ ev.preventDefault(); run((v, a, b) => gwMdInline(v, a, b, "italic")); }
    else if (k === "k"){ ev.preventDefault(); run((v, a, b) => gwMdLink(v, a, b)); }
    else return;
    sync();
  });
  sync(); return bar;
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
function milkdownRepair(text){
  return String(text)
    .replace(/\\\[((?:PLATZHALTER-ANEKDOTE|QUELLE PRÜFEN|MEDIZIN PRÜFEN|RECHT PRÜFEN|KONTINUITÄT PRÜFEN)(?::[^\]]*)?)\]/g, "[$1]")
    .replace(/\\\[([^\]\n]*)\]\{([^}\n]*\.baustein[^}\n]*)\}/g, "[$1]{$2}");
}
function milkdownValue(editor){
  const api = window.GWMilkdown;
  return api && editor ? milkdownRepair(api.getMarkdown(editor)) : "";
}
function milkdownPos(value, index){
  index = Math.max(0, Math.min(String(value).length, Number(index) || 0));
  const before = String(value).slice(0, index), line = before.split("\n").length - 1;
  return {line, ch:index - (before.lastIndexOf("\n") + 1)};
}
function milkdownIndex(value, pos){
  const lines = String(value).split("\n"), line = Math.max(0, Math.min(lines.length - 1, Number(pos && pos.line) || 0));
  let at = 0; for (let i = 0; i < line; i++) at += lines[i].length + 1;
  return Math.min(String(value).length, at + Math.max(0, Number(pos && pos.ch) || 0));
}
function milkdownNear(value, needle, approx){
  value = String(value); needle = String(needle);
  if (!needle) return Math.max(0, Math.min(value.length, approx));
  let i = value.indexOf(needle, Math.max(0, approx - 200));
  if (i < 0) i = value.indexOf(needle);
  return i < 0 ? Math.max(0, Math.min(value.length, approx)) : i;
}
function milkdownCursor(value, before){
  const tail = String(before).slice(-40);
  if (tail){ const i = value.indexOf(tail, Math.max(0, String(before).length - 200)); if (i >= 0) return i + tail.length; }
  return Math.min(String(before).length, String(value).length);
}
function milkdownPmAt(view, target){
  const doc = view.state.doc; let lo = 0, hi = doc.content.size;
  while (lo < hi){ const mid = (lo + hi) >> 1, n = doc.textBetween(0, mid, "\n").length; if (n < target) lo = mid + 1; else hi = mid; }
  return lo;
}
function milkdownSelection(editor, api, value){
  const view = editor && editor.action(ctx => ctx.get(api.editorViewCtx));
  if (!editor) return {from:0, to:0, text:"", value};
  if (!view) return {from:0, to:0, text:"", value};
  const sel = view.state.selection, before = view.state.doc.textBetween(0, sel.from, "\n"), quote = view.state.doc.textBetween(sel.from, sel.to, "\n");
  const from = quote ? milkdownNear(value, quote, before.length) : milkdownCursor(value, before);
  return {from, to:from + quote.length, text:value.slice(from, from + quote.length), value};
}
function milkdownPmRange(view, value, from, to){
  const plain = view.state.doc.textBetween(0, view.state.doc.content.size, "\n"), quote = value.slice(from, to);
  const at = quote ? milkdownNear(plain, quote, from) : Math.min(from, plain.length);
  return {from:milkdownPmAt(view, at), to:milkdownPmAt(view, at + quote.length)};
}
async function milkdownCreate(area){
  await milkdownAssets();
  const api = window.GWMilkdown;
  if (!api || !api.Editor) throw new Error("Milkdown ist nicht geladen.");
  const host = document.createElement("div"); host.className = "gw-milkdown"; host.id = "gw-milkdown";
  area.hidden = true; area.after(host);
  const source = area.value, trimFinalNewline = !source.endsWith("\n");
  const handlers = {change:[], cursorActivity:[]};
  const emit = name => (handlers[name] || []).slice().forEach(f => { try { f(); } catch (e) {} });
  let editor = null, view = null, dead = false, readOnly = false, pending = null, reloading = false, wantFocus = false, wantSel = null;
  const normalize = markdown => trimFinalNewline && String(markdown).endsWith("\n") ? String(markdown).slice(0, -1) : String(markdown);
  const current = () => dead ? area.value : pending !== null ? pending : normalize(milkdownValue(editor));
  const mount = async value => {
    host.innerHTML = "";
    return await api.Editor.make()
      .config(ctx => {
        ctx.set(api.rootCtx, host);
        ctx.set(api.defaultValueCtx, value);
        ctx.set(api.preserveSourceCtx, true);
        ctx.get(api.listenerCtx).markdownUpdated((_ctx, markdown) => {
          area.value = normalize(markdown);
          area.dispatchEvent(new Event("input", {bubbles:true}));
          emit("change"); emit("cursorActivity");
        });
      })
      .use(api.commonmark).use(api.gfm).use(api.listener).use(api.history).use(api.clipboard).use(api.cursor)
      .create();
  };
  const setReadOnly = next => {
    readOnly = !!next;
    if (editor && !dead) editor.action(ctx => ctx.get(api.editorViewCtx).setProps({editable:() => !readOnly}));
  };
  const focus = () => { if (view && view.dom && view.dom.isConnected) view.focus(); else wantFocus = true; };
  const fallback = msg => {
    dead = true; editor = null; view = null; host.remove(); area.hidden = false;
    const n = document.createElement("p"); n.className = "dim"; n.textContent = msg; area.before(n);
  };
  const reload = async () => {
    if (reloading || dead) return; reloading = true;
    while (pending !== null && !dead){
      const next = pending; pending = null;
      try {
        const nextEditor = await mount(next);
        const blocks = gwBlockParse(next);
        if (gwBlockSerialize(blocks) !== next) throw new Error("Milkdown-Blockparser verändert den Text; das normale Textfeld bleibt benutzbar.");
        const check = milkdownRoundtrip(next, milkdownValue(nextEditor));
        if (!check.ok) throw new Error("Milkdown bewahrt diesen Text nicht unverändert; das normale Textfeld bleibt benutzbar.");
        const old = editor; editor = nextEditor; view = editor.action(ctx => ctx.get(api.editorViewCtx));
        if (old) await old.destroy();
        if (wantSel){ const s = wantSel; wantSel = null; codemirror.setSelection(s.from, s.to); }
        if (wantFocus){ wantFocus = false; focus(); }
      } catch (e) {
        if (editor) await editor.destroy().catch(() => {});
        fallback(e && e.message || "Milkdown nicht verfügbar; das normale Textfeld bleibt benutzbar."); break;
      }
    }
    reloading = false;
  };
  try {
    editor = await mount(source);
    const blocks = gwBlockParse(source);
    if (gwBlockSerialize(blocks) !== source) throw new Error("Milkdown-Blockparser verändert den Text; das normale Textfeld bleibt benutzbar.");
    const check = milkdownRoundtrip(source, milkdownValue(editor));
    if (!check.ok) throw new Error("Milkdown bewahrt diesen Text nicht unverändert; das normale Textfeld bleibt benutzbar.");
    if (check.text !== area.value){ area.value = check.text; area.dispatchEvent(new Event("input", {bubbles:true})); }
    view = editor.action(ctx => ctx.get(api.editorViewCtx));
  } catch (e) { if (editor) await editor.destroy().catch(() => {}); area.hidden = false; host.remove(); throw e; }
  const onCursor = () => emit("cursorActivity");
  host.addEventListener("keyup", onCursor); host.addEventListener("mouseup", onCursor);
  const onSelection = () => { const sel = window.getSelection && window.getSelection(); if (sel && (host.contains(sel.anchorNode) || host.contains(sel.focusNode))) emit("cursorActivity"); };
  document.addEventListener("selectionchange", onSelection);
  const codemirror = {
    getValue: current,
    indexFromPos: pos => milkdownIndex(current(), pos),
    posFromIndex: index => milkdownPos(current(), index),
    getCursor: which => { const r = milkdownSelection(editor, api, current()); return milkdownPos(current(), which === "to" ? r.to : r.from); },
    getSelection: () => { const r = milkdownSelection(editor, api, current()); return r.text; },
    replaceRange: (text, from, to) => {
      const value = current(), a = milkdownIndex(value, from), b = milkdownIndex(value, to), next = value.slice(0, a) + String(text) + value.slice(b);
      area.value = next; area.dispatchEvent(new Event("input", {bubbles:true})); pending = next; wantFocus = true; emit("change"); reload();
    },
    getOption: name => name === "readOnly" ? readOnly : undefined,
    setOption: (name, value) => { if (name === "readOnly") setReadOnly(!!value); },
    on: (name, fn) => { if (handlers[name] && typeof fn === "function" && !handlers[name].includes(fn)) handlers[name].push(fn); },
    off: (name, fn) => { if (handlers[name]) handlers[name] = handlers[name].filter(f => f !== fn); },
    getWrapperElement: () => host,
    focus,
    setSelection: (from, to) => {
      if (!view) return;
      const r = milkdownPmRange(view, current(), milkdownIndex(current(), from), milkdownIndex(current(), to));
      const S = view.state.selection.constructor;
      view.dispatch(view.state.tr.setSelection(S.create(view.state.doc, r.from, r.to)).scrollIntoView());
      emit("cursorActivity");
    },
    scrollIntoView: () => { if (view && view.dom) view.dom.scrollIntoView({block:"center"}); },
    /* Einfügung der Leiste (#1307): Text setzen, Editor neu aufbauen, Auswahl danach wiederherstellen. */
    edit: (next, from, to) => {
      const value = String(next); pending = value; wantSel = {from, to};
      area.value = value; area.dispatchEvent(new Event("input", {bubbles:true})); emit("change"); reload();
    },
    addOverlay: () => {}, removeOverlay: () => {}
  };
  return {
    host, editor, codemirror, gui:{toolbar:null},
    value: current,
    setReadOnly,
    destroy: () => {
      dead = true; document.removeEventListener("selectionchange", onSelection);
      host.removeEventListener("keyup", onCursor); host.removeEventListener("mouseup", onCursor);
      area.hidden = false; host.remove(); if (editor) return editor.destroy();
    }
  };
}

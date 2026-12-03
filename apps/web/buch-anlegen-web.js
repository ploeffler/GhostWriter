/* ---------- Neues Buch anlegen (#951, library.book.create.open und library.book.create) ----------
   „Neues Buch“ im Bücherregal (und „Neues Buch in dieser Serie“) zeigt das Formular mit dem Widget „buch-anlegen“; „Anlegen“ macht, was scripts/library.py create_book() macht
   (START.md, „Neues Buch“): Branch <buch-prefix><kurztitel> vom Standard-Branch, darauf genau ein Commit „Neues Buch angelegt: <Arbeitstitel>“ mit project.working_title,
   title_short und author in ghostwriter.yml (Kommentare und Format bleiben), ohne series/, sources/, plugins/ und assistant.yml (die gehören auf den Standard-Branch), und
   .ghostwriter/update.yml mit dem Programmstand, falls es sie dort nicht gibt. Mit series_id ein zweiter Commit auf dem Standard-Branch: das Buch als nächster Band der Serie.
   Schreibend: braucht Schreibrecht und prüft den Namen erneut (Kurztitel, Branch, Branches im Repository). Der Eintrag in library.json entsteht durch die Action „Bücherregal
   aktualisieren“; bis dahin merkt sich das Regal das Buch als „im Aufbau“. Der Einstiegsdialog läuft im Chat (die App öffnet das Buch nicht). */
function bookSlug(t){   // wie scripts/library.py slug(): Umlaute ausschreiben, Akzente weg, klein, Bindestriche
  t = String(t || "").replace(/[äÄ]/g, "ae").replace(/[öÖ]/g, "oe").replace(/[üÜ]/g, "ue").replace(/ß/g, "ss").normalize("NFKD").replace(/[̀-ͯ]/g, "");
  return t.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}
/* Programmeinstellungen des Standard-Branchs: book_prefix, Programmstand für .ghostwriter/update.yml */
async function bookManifest(def){
  let m = {};
  try { m = window.jsyaml.load((await getFile("ghostwriter-manifest.yml", def, true)).text) || {}; } catch (e) {}
  const lib = m.library || {}, up = m.upstream || {};
  return {prefix:lib.book_prefix || "buch/", upstream:`${up.repo || ""}:${up.ref || "main"}`, version:String(m.version || "")};
}
/* Prüfung wie library.py name_check(): Gründe, warum der Name vergeben ist; branches = Namen aller Branches des Repositorys (null = unbekannt) */
function bookNameCheck(prefix, short, books, branches){
  const s = bookSlug(short), branch = prefix + s, taken = [];
  if (!s) taken.push("Kurztitel ergibt keinen Namen (nur Sonderzeichen)");
  for (const b of books){
    if (b.branch === branch) taken.push(`Branch ${branch} gibt es schon`);
    else if (s && b.slug === s) taken.push(`Kurztitel wie bei ${b.branch} (Auflagen-Tags wären nicht eindeutig)`);
  }
  if (s && branches && branches.has(branch) && !taken.length) taken.push(`Branch ${branch} gibt es schon`);
  return {branch, slug:s, taken};
}
/* Felder im Block project: von ghostwriter.yml setzen, ohne Kommentare und Format zu ändern (library.py set_project_fields) */
function setProjectFields(text, fields){
  const lines = text.split(/(?<=\n)/); let inside = false;
  for (let i = 0; i < lines.length; i++){
    const line = lines[i];
    if (/^project:\s*(#.*)?\n?$/.test(line)){ inside = true; continue; }
    if (inside && /^\S/.test(line)) break;
    const m = inside ? /^(  )([a-z_]+):(\s*)("[^"]*"|\S*)(\s*#.*)?(\n?)$/.exec(line) : null;
    if (m && Object.prototype.hasOwnProperty.call(fields, m[2])) lines[i] = `${m[1]}${m[2]}:${m[3] || " "}${JSON.stringify(fields[m[2]])}${m[5] || ""}${m[6]}`;
  }
  return lines.join("");
}
async function bookFormData(draft, soft){
  draft = draft || {}; const books = (S.lib && S.lib.books) || [], def = await defaultBranch(), man = await bookManifest(def);
  let ser = null, seriesText = "";
  if (draft.series_id){   // Neues Buch in einer Serie (#116): nächste Bandnummer, Autor vom letzten Band
    const sy = await serYaml(`series/${draft.series_id}/series.yml`);
    if (!sy && !soft) throw {message:"Die Serie „" + draft.series_id + "“ ist nicht lesbar (series/" + draft.series_id + "/series.yml)."};
    if (sy){ ser = {id:sy.id || draft.series_id, title:sy.title || draft.series_id, volumes:sy.volumes || []}; seriesText = `Band ${ser.volumes.length + 1} der Serie „${ser.title}“`; }
  }
  let latest = books.filter(b => b.author).sort((a, b) => String(a.updated_at || "").localeCompare(String(b.updated_at || "")));
  if (ser) latest = latest.filter(b => ser.volumes.includes(b.branch)).length ? latest.filter(b => ser.volumes.includes(b.branch)) : latest;
  let profAuthor = ""; try { profAuthor = String((window.jsyaml.load((await getFile("assistant.yml", def, true)).text) || {}).author || ""); } catch (e) {}
  const author = draft.author !== undefined ? draft.author : (latest.length || profAuthor) ? (latest.length && (ser || !profAuthor) ? latest[latest.length - 1].author : profAuthor) : "";
  return Object.assign(base(), {BRANCH_PREFIX:man.prefix, WORKING_TITLE:draft.working_title || "", TITLE_SHORT:draft.title_short || "", AUTHOR:author || "", ERROR_TEXT:draft.error || "",
    SERIES_ID:ser ? ser.id : "", SERIES_TITLE:ser ? ser.title : "", SERIES_VOLUME_NUMBER:ser ? ser.volumes.length + 1 : 0, SERIES_TEXT:seriesText,
    TAKEN:books.map(b => ({TAKEN_SLUG:b.slug || "", TAKEN_BRANCH:b.branch}))});
}
async function bookCreateOpen(data){
  S.from = S.view === "library" || !S.book ? {view:"library"} : here(); S.msg = null; S.view = "form";
  try { form("buch-anlegen", await bookFormData(data)); }
  catch (e) { S.msg = {kind:"err", html:esc(errText(e))}; show("library"); }
}
async function bookCreate(d){
  const title = String(d.working_title || "").trim(), short = String(d.title_short || "").trim() || title, author = String(d.author || "").trim(), sid = String(d.series_id || "").trim();
  const again = msg => { S.msg = null; return bookFormData({working_title:title, title_short:String(d.title_short || "").trim(), author, series_id:sid, error:msg}, true).then(x => { S.view = "form"; form("buch-anlegen", x); }); };
  busy("Buch wird angelegt …");
  try {
    needWrite();
    const info = await GW_PORTS.git.repoInfo(S.owner, S.repo);
    if (info && info.permissions && info.permissions.push === false) return again("Dein GitHub-Zugang hat kein Schreibrecht an diesem Repository. Ein Buch lässt sich hier nicht anlegen.");
    if (!title) return again("Arbeitstitel fehlt");
    const def = await defaultBranch(), man = await bookManifest(def);
    const cfgFile = await getFile("ghostwriter.yml", def, true), cfg = window.jsyaml.load(cfgFile.text) || {};
    if ((((cfg.structure || {}).chapters) || []).length) return again("Dieses Repository ist ein einzelnes Buch. Neue Bücher legt man in einer Bibliothek an (Standard-Branch ohne Kapitel).");
    const check = bookNameCheck(man.prefix, short, (S.lib && S.lib.books) || [], await existingBranches());
    let sy = null;
    if (sid){
      sy = await serYaml(`series/${sid}/series.yml`);
      if (!sy) check.taken.push("Die Serie „" + sid + "“ ist nicht lesbar");
      else if ((sy.volumes || []).includes(check.branch)) check.taken.push(`„${check.branch}“ ist schon Band dieser Serie`);
    }
    if (check.taken.length) return again(check.taken.join("; "));
    const files = [{path:"ghostwriter.yml", content:setProjectFields(cfgFile.text, {working_title:title, title_short:short, author})}];
    let hasState = true; try { await getFile(".ghostwriter/update.yml", def, true); } catch (e) { hasState = false; }
    if (!hasState) files.push({path:".ghostwriter/update.yml", content:window.jsyaml.dump({upstream:man.upstream, version:man.version, commit:cfgFile.commit || "", updated_at:new Date().toISOString().replace(/\.\d+Z$/, "Z"), skipped_workflows:[]}, {lineWidth:-1})});
    await GW_PORTS.git.createBranch(check.branch, def);
    await GW_PORTS.git.pushFiles(check.branch, files, `Neues Buch angelegt: ${title}`, "library.book.create", {prefixes:["series/", "sources/", "plugins/"], paths:["assistant.yml"]});
    let volume = 0;
    if (sy){   // zweiter Commit auf dem Standard-Branch: nächster Band der Serie
      const vols = (sy.volumes || []).concat([check.branch]); volume = vols.length;
      try { await GW_PORTS.git.pushFiles(def, [{path:`series/${sid}/series.yml`, content:window.jsyaml.dump(Object.assign({}, sy, {volumes:vols}), {lineWidth:-1})}], `Band ${volume} zur Serie „${sy.title || sid}“ hinzugefügt`, "library.book.create"); S.seriesFor = null; }
      catch (e) { volume = -1; S.seriesErr = errText(e); }
    }
    if (S.lib) S.lib.books = ((S.lib.books) || []).concat([{branch:check.branch, title, title_short:short, author, slug:check.slug, status:"setup", work_branch:"ghostwriter/" + check.branch, updated_at:new Date().toISOString()}]);
    S.msg = {kind:volume === -1 ? "warn" : "ok", html:`<b>Neues Buch „${esc(title)}“ angelegt</b> (${esc(check.branch)}).` + (volume > 0 ? ` Es ist Band ${volume} der Serie „${esc(sy.title || sid)}“.` : "")
      + (volume === -1 ? ` Der Eintrag in der Serie ist nicht gelungen: ${esc(S.seriesErr)} Trage das Buch in der Serie nach.` : "")
      + " Der Einstiegsdialog (Gliederung, Stil) läuft im Chat auf diesem Buch. Im Bücherregal steht es als „im Aufbau“; „Neu laden“ holt es von GitHub, sobald die Action „Bücherregal aktualisieren“ gelaufen ist."};
    S.from = null; return show("library");
  } catch (e) {
    if (e && e.status === 422 && /Reference already exists/i.test(e.message || "")) return again("Branch gibt es schon (inzwischen angelegt).");
    S.msg = {kind:"err", html:"<b>Nicht angelegt.</b> " + esc(errText(e))}; S.from = {view:"library"}; return show("library");
  }
}
GW_PORTS.actions = Object.assign(GW_PORTS.actions || {}, {"library.book.create.open": data => bookCreateOpen(data), "library.book.create": data => bookCreate(data || {})});

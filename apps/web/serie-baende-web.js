/* ---------- Bände der Serie (#951 1c, series.volume.add, series.volume.remove, series.reorder) ----------
   Auf der Seite einer Serie: „Band hinzufügen“ (Auswahl aus den Büchern ohne Serie), „Entfernen“ und „Reihenfolge speichern“. Wie scripts/series.py add | remove | reorder (START.md, „Serien“):
   nur series/<ser-id>/series.yml auf dem Standard-Branch ändert sich, ein Commit je Aktion; das Buch selbst bleibt unverändert. Ein Buch gehört zu höchstens einer Serie
   und muss ein Buch der Bibliothek sein; die Reihenfolge muss genau die Bände der Serie enthalten. Gelesen und geschrieben wird frisch (serLoad, serSave aus serie-bearbeiten-web.js). */
async function serDone(sid, text){ S.msg = {kind:"ok", html:text}; return show("series", sid); }
async function serFail(sid, e){ S.msg = {kind:"err", html:"<b>Nicht gespeichert.</b> " + esc(errText(e))}; return show("series", sid); }
async function serVolumeAdd(data){
  const sid = String((data && data.series_id) || ""), branch = String((data && data.branch) || ""); busy("Band wird hinzugefügt …");
  try {
    if (!branch) throw {message:"Buch fehlt"};
    const {def, s} = await serLoad(sid);
    if (!((S.lib && S.lib.books) || []).some(b => b.branch === branch)) throw {message:`„${branch}“ ist kein Buch dieser Bibliothek`};
    const vols = (s.volumes || []).slice(), other = (await serKnown()).find(k => (k.data.volumes || []).includes(branch));
    if (other && (other.id || other.dir) === s.id) throw {message:`„${branch}“ ist schon Band ${vols.indexOf(branch) + 1} dieser Serie`};
    if (other) throw {message:`„${branch}“ gehört schon zur Serie „${other.title}“; ein Buch gehört zu höchstens einer Serie.`};
    vols.push(branch); s.volumes = vols;
    await serSave(def, s, `Band ${vols.length} zur Serie „${s.title}“ hinzugefügt`, "series.volume.add");
    return serDone(sid, `<b>Band ${vols.length} hinzugefügt.</b> „${esc(branch)}“ gehört jetzt zur Serie „${esc(s.title)}“.`);
  } catch (e) { return serFail(sid, e); }
}
async function serVolumeRemove(data){
  const sid = String((data && data.series_id) || ""), branch = String((data && data.branch) || ""); busy("Band wird entfernt …");
  try {
    const {def, s} = await serLoad(sid), vols = (s.volumes || []).slice(), i = vols.indexOf(branch);
    if (i < 0) throw {message:`„${branch}“ ist kein Band dieser Serie`};
    vols.splice(i, 1); s.volumes = vols;
    await serSave(def, s, `Band aus der Serie „${s.title}“ entfernt`, "series.volume.remove");
    return serDone(sid, `<b>Band entfernt.</b> „${esc(branch)}“ ist nicht mehr in der Serie „${esc(s.title)}“; das Buch selbst bleibt unverändert.`);
  } catch (e) { return serFail(sid, e); }
}
async function serReorder(data){
  const sid = String((data && data.series_id) || ""), order = Array.isArray(data && data.order) ? data.order.map(String) : []; busy("Reihenfolge wird gespeichert …");
  try {
    const {def, s} = await serLoad(sid), vols = s.volumes || [];
    if (JSON.stringify(order.slice().sort()) !== JSON.stringify(vols.slice().sort())) throw {message:"Neue Reihenfolge muss genau die Bände der Serie enthalten. Lade die Serie neu."};
    s.volumes = order;
    await serSave(def, s, `Bandreihenfolge der Serie „${s.title}“ geändert`, "series.reorder");
    return serDone(sid, `<b>Reihenfolge gespeichert.</b> Serie „${esc(s.title)}“.`);
  } catch (e) { return serFail(sid, e); }
}
GW_PORTS.actions = Object.assign(GW_PORTS.actions || {}, {"series.volume.add": data => serVolumeAdd(data), "series.volume.remove": data => serVolumeRemove(data), "series.reorder": data => serReorder(data)});

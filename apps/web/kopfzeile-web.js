/* Kopfzeile (#1486): App und Repository stehen zweizeilig, damit die Zeile schmal bleibt.
   Die Werte und den Tooltip liefert version-web.js; hier steht nur die zweizeilige Form. */
function kopfzeileVersion(app, repo, name){
  const v = verText(app, repo, name);
  if (!name) return v;
  return {text: "App " + app + "\nRepository " + (repo || "?"), title: v.title, warn: v.warn};
}

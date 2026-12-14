-- Kapitelverzeichnis (#1113): citeproc füllt jeden Platz mit allen Quellen.
-- Dieser Filter läuft danach und behält je Platz nur die dort zitierten Einträge.
function Div(el)
  if el.identifier ~= 'refs' or not el.classes:includes('chapter-refs') then
    return nil
  end
  local keep = {}
  for id in (el.attributes['data-cites'] or ''):gmatch('[^,%s]+') do
    keep[id] = true
  end
  local out = {}
  for _, child in ipairs(el.content) do
    if child.t == 'Div' and child.classes:includes('csl-entry') then
      local id = child.identifier:gsub('^ref%-', '')
      if keep[id] then
        table.insert(out, child)
      end
    else
      table.insert(out, child)
    end
  end
  el.content = out
  if #out == 0 then
    return {}
  end
  return el
end

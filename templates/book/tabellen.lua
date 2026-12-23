-- Tabellenzellen im PDF: unsichtbarer Anfang, damit lange Wörter trennen (#1864).
-- Steht ein langes Wort allein am Anfang einer Zelle, trennt TeX es nicht und es ragt über
-- den Spaltenrand; ein Nullabstand davor (`\hspace{0pt}`) gibt ihm die Trennstelle. Er muss
-- hinter einem Sprungziel stehen: `\hspace{0pt}\phantomsection\label{…}…` bleibt bei
-- geladenem hyperref ungebrochen, `\phantomsection\label{…}{\hspace{0pt}…}` bricht.
-- Nur LaTeX: in EPUB, DOCX und HTML brechen Wörter ohnehin um, dort bleibt der Text unverändert.

local function padding()
  if not FORMAT:match('latex') then return nil end
  return pandoc.RawInline('latex', '\\hspace{0pt}')
end

local function padded(blocks)
  local out = pandoc.Blocks({})
  for i, block in ipairs(blocks) do
    local mark = (i == 1 and (block.t == 'Plain' or block.t == 'Para')) and padding() or nil
    if mark then
      local content = block.content
      if content[1] and content[1].t == 'Span' then
        content[1].content:insert(1, mark)
      else
        content:insert(1, mark)
      end
      out:insert(pandoc[block.t](content))
    else
      out:insert(block)
    end
  end
  return out
end

local function cells(row)
  for _, cell in ipairs(row.cells) do
    cell.contents = padded(cell.contents)
  end
end

function Table(table)
  for _, row in ipairs(table.head.rows) do cells(row) end
  for _, body in ipairs(table.bodies) do
    for _, row in ipairs(body.body) do cells(row) end
  end
  return table
end

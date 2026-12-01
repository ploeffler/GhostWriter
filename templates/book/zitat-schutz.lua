-- GhostWriter: Schutz freistehender @-Wörter vor dem Zitatfilter (#789)
--
-- Läuft VOR `--citeproc`. Pandoc liest jedes `@wort` und `[@wort, S. 1]` als Zitat; citeproc setzt dann
-- „(wort?)“. Quellen im Quellenverzeichnis heißen immer `src-…`. Dieser Filter gibt jedes Zitat, das nicht
-- ausschließlich aus Kennungen `src-…` besteht, als Text zurück (`@peter`, `[@unbekannt, S. 1]`) und meldet es
-- auf stderr. Zitate mit `src-…` bleiben unverändert und gehen an citeproc.

local function is_source(id)
  return id == '*' or id:sub(1, 4) == 'src-'   -- '*': nocite: '@*' (alle Quellen, sources.bibliography.scope: all)
end

function Cite(el)
  for _, c in ipairs(el.citations) do
    if not is_source(c.id) then
      io.stderr:write('[zitat-schutz] @' .. c.id .. ' ist keine Quelle (Kennungen beginnen mit src-); bleibt Text\n')
      return el.content
    end
  end
  return nil
end

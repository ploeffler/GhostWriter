# Zitierstile (CSL)

Die Stildateien in diesem Ordner steuern, wie pandoc Zitate (`[@src-…]`) als Fußnoten und im Literaturverzeichnis setzt (#789, Q25). Sie werden nur verwendet, wenn im Buchprofil `sources.enabled: true` steht.

## chicago-notes-bibliography.csl

- **Stil:** Chicago Manual of Style, 18. Auflage (Notes and Bibliography), Autor der Stildatei: Andrew Dunning.
- **Herkunft:** [citation-style-language/styles](https://github.com/citation-style-language/styles), Datei `chicago-notes-bibliography.csl`, Stand Commit `92058423c6cc23b030b5de741ac89a3a90194225`.
- **Lizenz:** [Creative Commons Attribution-ShareAlike 3.0](http://creativecommons.org/licenses/by-sa/3.0/). Die Datei liegt **unverändert** hier (Entscheidung D6-1). Die Lizenz gilt für die Stildatei, nicht für das Buch, das sie beim Satz benutzt.
- **Sprache:** Die Datei hat keine `default-locale`. Beim Buchbau entsteht im Temp-Ordner eine Kopie mit der Sprache des Buchs (`project.language`); die Datei hier bleibt unverändert (Entscheidung D6-3).

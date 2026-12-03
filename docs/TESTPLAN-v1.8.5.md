# Testplan v1.8.5

Handabnahme für das Release 1.8.5 (Ansicht „Bevollmächtigungen“, Team-Eintrag als Freigabegrundlage). Die automatischen Tests laufen in `validate`. Hier stehen nur die Prüfungen, die ein Mensch macht. Sie sind **keine Voraussetzung** für die Veröffentlichung; offene Punkte (⏳) werden nachgeholt. Die offenen Punkte von [Testplan v1.8.2](TESTPLAN-v1.8.2.md), [Testplan v1.8.3](TESTPLAN-v1.8.3.md) und [Testplan v1.8.4](TESTPLAN-v1.8.4.md) bleiben dort.

Legende: ✅ bestanden · ❌ fehlgeschlagen · ⏳ offen · — nicht anwendbar

## 1. Ansicht „Bevollmächtigungen“ in der Web-App (#924)

| Prüfung | Ergebnis |
|---|---|
| In der Bibliothek YAWA als Eigentümer: Knopf „Bevollmächtigungen“ erscheint in der Kopfzeile, für Bearbeiter und Leser nicht | ⏳ |
| Zwei Bücher wählen, Zielkonto prüfen, Sicherheitsabfrage bestätigen: ein Träger-PR (Entwurf), je Buch ein Review, Ergebnistabelle grün | ⏳ |
| Ein Review zurücknehmen oder bearbeiten: die Ansicht erkennt ihn als ungültig | ⏳ |
| Leerer Träger-PR und Entwurf im privaten Repository: GitHub akzeptiert beides, sonst greift der Rückfall ohne Entwurf | ⏳ |

## 2. Team-Eintrag als Freigabegrundlage (#949)

| Prüfung | Ergebnis |
|---|---|
| Cloud-Sitzung an YAWA: `approval_authority.py BUCH actor` mit einem Konto, dessen Team-Eintrag `approve: true` der Eigentümer gesetzt hat, nennt `basis: team` | ⏳ |
| Derselbe Eintrag, von einem Bearbeiter gesetzt: gesperrt mit „Team-Eintrag nicht vom Eigentümer, zählt nicht“ | ⏳ |

---

<p align="right"><sub>Entwickelt mit Unterstützung von Claude (Anthropic) · <a href="https://claude.ai">claude.ai</a><br>Entwickelt mit Unterstützung von Codex (OpenAI)</sub>&nbsp;&nbsp;<picture><source media="(prefers-color-scheme: dark)" srcset="../assets/logo-dark.svg"><img src="../assets/logo.svg" alt="GhostWriter" height="22" align="absmiddle"></picture></p>

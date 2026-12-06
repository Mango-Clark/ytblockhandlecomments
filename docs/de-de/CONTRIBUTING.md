<!-- Generated from src/template templates by npm run build. Edit the templates instead. -->
# Mitwirken

[English](../../CONTRIBUTING.md) | [한국어](../ko-kr/CONTRIBUTING.md) | [Deutsch](CONTRIBUTING.md)

## Vor dem Start

- Lies das `AGENTS.md` im Repository-Stamm und alle `AGENTS.md`, die für den Bereich deiner Änderung gelten.
- Beginne mit `dev`. Arbeite nicht direkt auf `master`.
- Verwende einen passenden Branch im Format `feature/<slug>`, `fix/<slug>` oder `docs/<slug>`.

## Änderungen vornehmen

- Halte jede Änderung eng umrissen und bewahre bereits vorhandene, nicht zugehörige Änderungen im Arbeitsverzeichnis.
- Bearbeite TypeScript-Quellen in `src/`; `ytblockhandlecomments.js` wird generiert. Führe nach Änderungen an Quellen `npm run build` aus und nimm die generierte Ausgabe mit auf.
- Bearbeite generierte Dokumentation in `src/template/` und führe `npm run build` aus. Pflege `docs/AGENTS.md` direkt.
- Wenn du nur die TODO-Liste aktualisierst, bearbeite `src/template/docs/TODO.md` und `docs/TODO.md` direkt. Überspringe den Build und nimm die Änderungen in den nächsten Commit auf.
- Aktualisiere zuerst Englisch und danach die in `i18n-mason.toml` für das Dokument aufgeführten Übersetzungen. Halte Abschnittsreihenfolge, Links, Befehle, Daten und Versionen einheitlich.
- UI und README unterstützen zehn Sprachen. Aktualisiere zuerst den englischen Nachrichtenvertrag und anschließend alle Kataloge und README-Übersetzungen. Parameter, Befehle und maschinenlesbare Kennungen bleiben unverändert. Native Sprachnamen, README-Pfade und Übersetzungsbeiträge stehen in `src/i18n/locales.ts`; den Umfang dokumentiert `i18n-mason.toml`.
- Nicht englische Dokumentation gehört nach `docs/<locale>/`, Vorlagen generierter Dokumentation an den entsprechenden Ort unter `src/template/docs/<locale>/`. Die koreanische CONTRIBUTING-Datei wird direkt unter `docs/ko-kr/CONTRIBUTING.md` gepflegt.
- Dokumentiere technisch relevante Änderungen unter `Unreleased` in den passenden CHANGELOG-Dateien und verwende die vorhandenen Keep-a-Changelog-Kategorien.
- Beschreibungen von Nutzerverhalten, Speicherung und Kompatibilität müssen der Implementierung entsprechen.

## Prüfen und einreichen

- Führe vor der Einreichung `npm run verify` aus. Der Befehl prüft Code-Linting, Markdown-Linting, Typen, Tests, Build und generierte Ausgaben.
- Für kleinere Prüfungen während der Arbeit eignen sich `npm run lint`, `npm run lint:markdown`, `npm run typecheck`, `npm test`, `npm run build` und `npm run check:build`.
- Verwende Conventional Commits mit einem zulässigen Typ, zum Beispiel `docs: add contribution guide` oder `fix: preserve pair state`.
- Erstelle einen Pull Request mit Ziel `dev`. Fasse die Änderung zusammen und liste die ausgeführten Prüfungen samt Ergebnissen auf. Pushe nicht direkt nach `master`.
- Ändere keine Version und erstelle kein Release ohne ausdrückliche Aufforderung. Releases verwenden `npm run bump:version -- <MAJOR.MINOR.PATCH>`.
- Für ein Release eines Commits aus dem dev-Verlauf verwende `npm run bump:version -- <MAJOR.MINOR.PATCH> --base <SHA>`.

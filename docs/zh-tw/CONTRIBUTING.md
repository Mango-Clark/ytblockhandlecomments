<!-- Generated from src/template templates by npm run build. Edit the templates instead. -->
# 貢獻指南

[English](../../CONTRIBUTING.md) | [한국어](../ko-kr/CONTRIBUTING.md) | [繁體中文](CONTRIBUTING.md)

## 開始之前

- 閱讀儲存庫根目錄的 `AGENTS.md`，以及適用於修改區域的其他 `AGENTS.md`。
- 從 `dev` 開始。不要直接在 `master` 上工作。
- 使用符合目的的分支，名稱格式為 `feature/<slug>`、`fix/<slug>` 或 `docs/<slug>`。

## 進行變更

- 每次變更都應聚焦，並保留工作目錄中既有的無關修改。
- 在 `src/` 中編輯 TypeScript 原始碼；`ytblockhandlecomments.js` 是產生檔案。修改原始碼後執行 `npm run build`，並納入產生結果。
- 在 `src/template/` 中編輯產生文件並執行 `npm run build`。直接維護 `docs/AGENTS.md`。
- 只更新 TODO 時，直接編輯 `src/template/docs/TODO.md` 和 `docs/TODO.md`，略過建置，並將變更納入下一次提交。
- 先更新英文，再更新 `i18n-mason.toml` 為該文件列出的譯文。保持章節順序、連結、指令、日期和版本一致。
- UI 和 README 支援十種語言。先更新英文訊息契約，再更新所有目錄和 README 譯文。保留參數、命令和機器識別碼。原生語言名稱、README 路徑和譯者資訊由 `src/i18n/locales.ts` 管理，範圍記錄在 `i18n-mason.toml`。
- 非英語文件放在 `docs/<locale>/`，產生文件的範本放在 `src/template/docs/<locale>/` 對應位置。韓語 CONTRIBUTING 由 `docs/ko-kr/CONTRIBUTING.md` 直接維護。
- 有意義的技術變更應使用既有 Keep a Changelog 類別，記錄在對應 CHANGELOG 的 `Unreleased` 下。
- 面向使用者的行為、儲存方式和相容性說明必須符合實作。

## 驗證並提交

- 提交前執行 `npm run verify`。此命令會檢查程式碼 lint、Markdown lint、型別、測試、建置和產生結果。
- 開發期間可視需要執行較小的檢查：`npm run lint`、`npm run lint:markdown`、`npm run typecheck`、`npm test`、`npm run build` 或 `npm run check:build`。
- 使用允許類型的 Conventional Commit，例如 `docs: add contribution guide` 或 `fix: preserve pair state`。
- 建立目標為 `dev` 的 pull request，摘要說明變更並列出驗證命令及結果。不要直接推送到 `master`。
- 未經明確要求，不要變更版本或建立 release。Release 使用 `npm run bump:version -- <MAJOR.MINOR.PATCH>`。
- 發布 dev 歷史中的提交時，使用 `npm run bump:version -- <MAJOR.MINOR.PATCH> --base <SHA>`。

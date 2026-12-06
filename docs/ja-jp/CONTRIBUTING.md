<!-- Generated from src/template templates by npm run build. Edit the templates instead. -->
# 貢献ガイド

[English](../../CONTRIBUTING.md) | [한국어](../ko-kr/CONTRIBUTING.md) | [日本語](CONTRIBUTING.md)

## 作業を始める前に

- リポジトリ直下の `AGENTS.md` と、変更する領域に適用される `AGENTS.md` を読んでください。
- `dev` ブランチから開始してください。`master` で直接作業しないでください。
- `feature/<slug>`、`fix/<slug>`、`docs/<slug>` の形式で目的に合ったブランチを使ってください。

## 変更を加える

- 変更範囲を絞り、作業ツリーにある無関係な変更を保持してください。
- TypeScript ソースは `src/` で編集してください。`ytblockhandlecomments.js` は生成ファイルです。ソースを変更したら `npm run build` を実行し、生成物も含めてください。
- 生成ドキュメントは `src/template/` で編集し、`npm run build` を実行してください。`docs/AGENTS.md` は直接管理します。
- TODO のみを更新する場合は、`src/template/docs/TODO.md` と `docs/TODO.md` の両方を直接編集してください。ビルドは省略し、変更を次のコミットに含めてください。
- 英語を先に更新し、次に `i18n-mason.toml` で対象ドキュメントに指定されている翻訳を更新してください。セクション順、リンク、コマンド、日付、バージョンを揃えてください。
- UI と README は10言語に対応しています。英語のメッセージ契約を先に更新し、すべてのカタログと README の翻訳を更新してください。パラメーター、コマンド、機械向け識別子はそのままにしてください。言語のネイティブ名、README のパス、翻訳者情報は `src/i18n/locales.ts`、対象範囲は `i18n-mason.toml` で管理します。
- 英語以外のドキュメントは `docs/<locale>/` に置き、生成ドキュメントのテンプレートは `src/template/docs/<locale>/` の対応する場所に置いてください。韓国語の CONTRIBUTING は `docs/ko-kr/CONTRIBUTING.md` で直接管理します。
- 技術的に意味のある変更は、既存の Keep a Changelog カテゴリーを使い、対応する CHANGELOG の `Unreleased` に記録してください。
- ユーザー向けの動作、保存方法、互換性の説明を実装に合わせてください。

## 検証して提出する

- 提出前に `npm run verify` を実行してください。コード lint、Markdown lint、型チェック、テスト、ビルド、生成結果の検証を行います。
- 作業中の個別チェックには `npm run lint`、`npm run lint:markdown`、`npm run typecheck`、`npm test`、`npm run build`、`npm run check:build` を使えます。
- 許可された種類を使う Conventional Commit を作成してください。例: `docs: add contribution guide`、`fix: preserve pair state`。
- `dev` を対象に pull request を作成してください。変更内容と実行した検証コマンド、その結果を記載してください。`master` に直接 push しないでください。
- 明示的な依頼なしにバージョンを変更したり release したりしないでください。Release には `npm run bump:version -- <MAJOR.MINOR.PATCH>` を使ってください。
- dev 履歴のコミットをリリースするには `npm run bump:version -- <MAJOR.MINOR.PATCH> --base <SHA>` を使用します。

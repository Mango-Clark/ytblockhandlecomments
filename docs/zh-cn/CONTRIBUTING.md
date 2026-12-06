<!-- Generated from src/template templates by npm run build. Edit the templates instead. -->
# 贡献指南

[English](../../CONTRIBUTING.md) | [한국어](../ko-kr/CONTRIBUTING.md) | [简体中文](CONTRIBUTING.md)

## 开始之前

- 阅读仓库根目录的 `AGENTS.md`，以及适用于所改区域的其他 `AGENTS.md`。
- 从 `dev` 开始。不要直接在 `master` 上工作。
- 使用符合目的的分支，名称格式为 `feature/<slug>`、`fix/<slug>` 或 `docs/<slug>`。

## 进行更改

- 每次更改都应聚焦，并保留工作区中已有的无关改动。
- 在 `src/` 中编辑 TypeScript 源码；`ytblockhandlecomments.js` 是生成文件。修改源码后运行 `npm run build`，并提交生成结果。
- 在 `src/template/` 中编辑生成文档并运行 `npm run build`。直接维护 `docs/AGENTS.md`。
- 仅更新 TODO 时，直接编辑 `src/template/docs/TODO.md` 和 `docs/TODO.md`，跳过构建，并将更改包含在下一次提交中。
- 先更新英文，再更新 `i18n-mason.toml` 为该文档列出的译文。保持章节顺序、链接、命令、日期和版本一致。
- UI 和 README 支持十种语言。先更新英文消息契约，再更新全部目录和 README 译文。保留参数、命令和机器标识符。原生语言名称、README 路径和译者信息由 `src/i18n/locales.ts` 管理，范围记录在 `i18n-mason.toml`。
- 非英语文档放在 `docs/<locale>/`，生成文档的模板放在 `src/template/docs/<locale>/` 对应位置。韩语 CONTRIBUTING 由 `docs/ko-kr/CONTRIBUTING.md` 直接维护。
- 有意义的技术变更应使用现有 Keep a Changelog 类别，记录在对应 CHANGELOG 的 `Unreleased` 下。
- 面向用户的行为、存储方式和兼容性说明必须与实现一致。

## 验证并提交

- 提交前运行 `npm run verify`。该命令会检查代码 lint、Markdown lint、类型、测试、构建和生成结果。
- 开发期间可按需运行较小的检查：`npm run lint`、`npm run lint:markdown`、`npm run typecheck`、`npm test`、`npm run build` 或 `npm run check:build`。
- 使用允许类型的 Conventional Commit，例如 `docs: add contribution guide` 或 `fix: preserve pair state`。
- 创建目标为 `dev` 的 pull request，概述改动并列出验证命令及结果。不要直接推送到 `master`。
- 未经明确要求，不要更改版本或创建 release。Release 使用 `npm run bump:version -- <MAJOR.MINOR.PATCH>`。
- 发布 dev 历史中的提交时，使用 `npm run bump:version -- <MAJOR.MINOR.PATCH> --base <SHA>`。

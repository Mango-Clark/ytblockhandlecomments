<!-- Generated from src/template templates by npm run build. Edit the templates instead. -->
# Como contribuir

[English](../../CONTRIBUTING.md) | [한국어](../ko-kr/CONTRIBUTING.md) | [Português](CONTRIBUTING.md)

## Antes de começar

- Leia o `AGENTS.md` na raiz do repositório e os arquivos `AGENTS.md` aplicáveis à área que você vai alterar.
- Comece pela branch `dev`. Não trabalhe diretamente em `master`.
- Use uma branch adequada ao objetivo, no formato `feature/<slug>`, `fix/<slug>` ou `docs/<slug>`.

## Faça as alterações

- Mantenha cada alteração focada e preserve mudanças não relacionadas já existentes na árvore de trabalho.
- Edite o código-fonte TypeScript em `src/`; `ytblockhandlecomments.js` é gerado. Depois de alterar o código-fonte, execute `npm run build` e inclua a saída gerada.
- Edite a documentação gerada em `src/template/` e execute `npm run build`. Mantenha `docs/AGENTS.md` diretamente.
- Para atualizar apenas o TODO, edite `src/template/docs/TODO.md` e `docs/TODO.md` diretamente. Pule a geração e inclua as alterações no próximo commit.
- Atualize primeiro o inglês e depois as traduções do documento listadas em `i18n-mason.toml`. Preserve a ordem das seções, links, comandos, datas e versões.
- A interface e o README oferecem suporte a dez idiomas. Atualize primeiro o contrato de mensagens em inglês e, em seguida, todos os catálogos e traduções do README. Preserve parâmetros, comandos e identificadores de máquina. Nomes nativos, caminhos do README e créditos de tradução ficam em `src/i18n/locales.ts`; o escopo é registrado em `i18n-mason.toml`.
- Coloque documentos que não estejam em inglês em `docs/<locale>/` e os modelos da documentação gerada nos caminhos correspondentes em `src/template/docs/<locale>/`. O CONTRIBUTING em coreano é mantido diretamente em `docs/ko-kr/CONTRIBUTING.md`.
- Registre mudanças técnicas relevantes em `Unreleased` nos CHANGELOGs correspondentes, usando as categorias Keep a Changelog existentes.
- As descrições de comportamento visível, armazenamento e compatibilidade devem corresponder à implementação.

## Valide e envie

- Antes de enviar, execute `npm run verify`. O comando verifica lint de código e Markdown, tipos, testes, build e saídas geradas.
- Para verificações menores durante o trabalho, use `npm run lint`, `npm run lint:markdown`, `npm run typecheck`, `npm test`, `npm run build` ou `npm run check:build`.
- Use Conventional Commits com um tipo permitido, por exemplo `docs: add contribution guide` ou `fix: preserve pair state`.
- Abra um pull request com destino a `dev`. Resuma as alterações e liste os comandos de verificação executados e seus resultados. Não faça push diretamente para `master`.
- Não altere a versão nem crie uma release sem solicitação explícita. Releases usam `npm run bump:version -- <MAJOR.MINOR.PATCH>`.
- Para lançar um commit do histórico de dev, use `npm run bump:version -- <MAJOR.MINOR.PATCH> --base <SHA>`.

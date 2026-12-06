<!-- Generated from src/template templates by npm run build. Edit the templates instead. -->
# Contribuer

[English](../../CONTRIBUTING.md) | [한국어](../ko-kr/CONTRIBUTING.md) | [Français](CONTRIBUTING.md)

## Avant de commencer

- Lisez le `AGENTS.md` à la racine du dépôt ainsi que tout fichier `AGENTS.md` applicable à la zone modifiée.
- Partez de `dev`. Ne travaillez pas directement sur `master`.
- Utilisez une branche adaptée au travail, au format `feature/<slug>`, `fix/<slug>` ou `docs/<slug>`.

## Modifier le projet

- Limitez chaque modification à un objectif précis et préservez les changements sans rapport déjà présents dans l’arborescence de travail.
- Modifiez les sources TypeScript dans `src/` ; `ytblockhandlecomments.js` est généré. Après toute modification des sources, exécutez `npm run build` et incluez le résultat généré.
- Modifiez la documentation générée dans `src/template/` et exécutez `npm run build`. Gérez `docs/AGENTS.md` directement.
- Pour une mise à jour limitée à TODO, modifiez directement `src/template/docs/TODO.md` et `docs/TODO.md`. Ignorez la génération et incluez les modifications dans le prochain commit.
- Mettez à jour l’anglais d’abord, puis les traductions du document indiquées dans `i18n-mason.toml`. Conservez le même ordre des sections, les liens, commandes, dates et versions.
- L’interface et le README prennent en charge dix langues. Mettez d’abord à jour le contrat des messages anglais, puis tous les catalogues et traductions du README. Préservez les paramètres, commandes et identifiants machine. Les noms natifs, chemins du README et crédits de traduction sont définis dans `src/i18n/locales.ts` ; `i18n-mason.toml` consigne le périmètre.
- Placez les documents non anglais dans `docs/<locale>/` et leurs modèles générés au chemin correspondant sous `src/template/docs/<locale>/`. Le CONTRIBUTING coréen est géré directement dans `docs/ko-kr/CONTRIBUTING.md`.
- Consignez les changements techniques significatifs sous `Unreleased` dans les CHANGELOG correspondants, avec les catégories Keep a Changelog existantes.
- Les descriptions du comportement, du stockage et de la compatibilité visibles par l’utilisateur doivent correspondre à l’implémentation.

## Vérifier et soumettre

- Avant de soumettre, exécutez `npm run verify`. Cette commande vérifie le lint du code et du Markdown, les types, les tests, le build et les sorties générées.
- Pour des vérifications ciblées pendant le travail, utilisez `npm run lint`, `npm run lint:markdown`, `npm run typecheck`, `npm test`, `npm run build` ou `npm run check:build`.
- Utilisez Conventional Commits avec un type autorisé, par exemple `docs: add contribution guide` ou `fix: preserve pair state`.
- Ouvrez une pull request vers `dev`. Résumez les changements et indiquez les commandes de vérification exécutées avec leurs résultats. Ne poussez pas directement sur `master`.
- Ne changez pas de version et ne créez pas de release sans demande explicite. Pour une release, utilisez `npm run bump:version -- <MAJOR.MINOR.PATCH>`.
- Pour publier un commit de l’historique dev, utilisez `npm run bump:version -- <MAJOR.MINOR.PATCH> --base <SHA>`.

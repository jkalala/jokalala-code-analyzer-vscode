# Jokalala Code Analyzer — VS Code extension

Version **2.7.2**. License: MIT. Requires VS Code 1.85.0 or newer.

This repository is the VS Code extension only. The paper archive is a separate repository: https://github.com/jkalala/jokalala-analyzer-archive

No DOI has been issued.

## What this snapshot contains

- The extension in `src/`, compiled by `npm run compile` into `dist/extension.js` (that directory is not committed).
- Five JSON rule packs under `packages/analyzer-rule-packs/packs/`: Java 10, JavaScript 27, patterns 7, Python 16, and secrets 12. That is 72 rules in the files.
- A JavaScript/TypeScript taint pass, comment suppression, and a workspace baseline, as described in `CHANGELOG.md` for 2.6.0.
- A client for a separate local analyzer service (`/api/analyze/batch`), as described in `CHANGELOG.md` for 2.7.0. This repository does not contain that service or the Rust CLI.

## What this snapshot is not

Paper measurements, release binaries, SARIF logs, and reviewer labels belong in the archive repository above. They are not in this tree. This extension version is not one of the measured CLI files.

No precision, recall, F1, or OWASP score is stated here. The words "precision" and "full" in the settings are profile names.

Older product pages under `docs/getting-started/` describe earlier versions. They are not results.

## Build

```text
pnpm install
pnpm run compile
pnpm test
```

`pnpm run compile` typechecks, builds the rule-pack package, and writes the esbuild bundle. `pnpm test` runs the unit tests and checks that `dist/extension.js` exists.

Pack fixture check:

```text
cd packages/analyzer-rule-packs
pnpm run compile && pnpm run test:parity
```

## Run

Install the built extension in VS Code, or package it with `pnpm run package`. Sign-in is optional and is only used for the cloud tier. On-save analysis uses the local tier. A project scan can call the local analyzer service when `jokalala.localEngine.enabled` is on. The service URL is accepted only on loopback.

Analysis runs locally by default. To enable cloud analysis, set `jokalala.analysisTier` or `jokalala.cloudEnrichmentEnabled` in VS Code User Settings. Source uploads require a trusted workspace. Jokalala credentials are sent only to the official HTTPS service.

Settings are listed in `package.json` and summarized in `docs/analyzer/LOCAL-TIER1.md`.

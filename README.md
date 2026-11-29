# Jokalala Code Analyzer — VS Code extension

Version **2.7.2**. License: MIT. Requires VS Code 1.85.0 or newer.

This repository is a source snapshot of the VS Code extension. It is the public archive intended to accompany the Jokalala analyzer papers. It is not a measurement record.

## What this snapshot contains

- The extension in `src/`, compiled by `npm run compile` into `dist/extension.js` (that directory is not committed).
- Five JSON rule packs under `packages/analyzer-rule-packs/packs/`: Java 10, JavaScript 27, patterns 7, Python 16, and secrets 12. That is 72 rules in the files.
- A JavaScript/TypeScript taint pass, comment suppression, and a workspace baseline, as described in `CHANGELOG.md` for 2.6.0.
- A client for a separate local analyzer service (`/api/analyze/batch`), as described in `CHANGELOG.md` for 2.7.0. This repository does not contain that service or the Rust CLI.

The archive checklist, including what is missing, is [`ARTIFACT.md`](ARTIFACT.md).

## What this snapshot is not

Paper 1 reports CLI release files identified by SHA-256, SARIF counts, and a gate fixture. Those binaries and logs are not in this repository, and this extension version is not one of those files.

Paper 2 reports fixture evidence under paths in its own source tree. Those paths are not in this repository, and this commit is not claimed to be the commit that produced them.

No precision, recall, F1, or OWASP score is stated here. The words "precision" and "full" in the settings are profile names. No DOI has been issued for this snapshot. Cite the repository URL and the commit from `git rev-parse HEAD`.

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

Settings are listed in `package.json` and summarized in `docs/analyzer/LOCAL-TIER1.md`.

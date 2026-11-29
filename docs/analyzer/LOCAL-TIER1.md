# Local Deterministic Tier-1 Engine

## Architecture

```
IDE save / analyze
  → Tier 1 LocalDeterministicEngine (bundled JSON packs + JS/TS AST)
       → instant findings, $0 infra
  → Tier 2 Cloud Stage-1 (hybrid / deep / full / project)
       → EnhancedStaticCodeAnalyzer v2, same pack IDs
  → Tier 3 Cloud Stage-2 LLM/CVE (deferred — Deep Audit later)
```

## Shared packs

Source of truth: `packages/analyzer-rule-packs/`

| Pack | Role |
|------|------|
| `jokalala.secrets@1.1.0` | Hardcoded secrets (12 rules) |
| `jokalala.patterns@1.6.0` | Surface patterns (7 rules) |
| `jokalala.javascript@1.1.0` | JS/TS rules (27 rules) |
| `jokalala.python@1.0.0` | Python rules (16 rules) |
| `jokalala.java@1.0.0` | Java rules (10 rules) |

Cloud Stage-1 loads the same JSON via `getBuiltinPacksDir()` (prefers the shared package path). Responses stamp `metadata.rulePackVersions` for parity.

## VS Code settings

| Setting | Values | Default |
|---------|--------|---------|
| `jokalala.analysisTier` | `local` \| `hybrid` \| `cloud` | `hybrid` |
| `jokalala.analysisMode` | `quick` \| `deep` \| `full` | `full` |
| `jokalala.localPackProfile` | `precision` \| `full` | `precision` |

Mapping:

- **quick** → always **local** Tier-1 (on-save auto-analyze uses quick)
- **precision** packs → secrets + JS/TS high-signal rules (low noise)
- **full** packs → also loads Semgrep-lite `jokalala.patterns`
- **deep / full** → respect `analysisTier` (hybrid merges local + cloud, dedupe by CWE+line)
- **Network down** → the local tier still runs. That is not a measured quality comparison.
- A failed parse skips AST rules. The local engine can suppress a sink it treats as known-safe, including DOMPurify and `shell:false`.

Finding metadata includes `source: 'local-pack' | 'cloud'`, `packId`, `packVersion`, `engineTier: 1|2`.

## When cloud runs

- Explicit Analyze File/Project with hybrid or cloud tier
- deep/full modes when tier is hybrid/cloud
- Not on default on-save (local-only)

## Bundle budget

Extension is **esbuild-bundled** (single `dist/extension.js` with packs + Babel). Host loads one JS file instead of 400+ modules. CI checks VSIX size via `scripts/check-vsix-size.js` (default **1.4MB** ceiling).

## Parity tests

```bash
cd packages/analyzer-rule-packs
pnpm run compile && pnpm run test:parity
```

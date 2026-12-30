# PRODUCT.md — Stratify

## What this product is

Stratify is an interactive, deterministic, replayable computational sociology simulation workbench. A deterministic TypeScript core computes all numerical settlements (wealth accumulation, class ascent/descent, competition transfers, lifespan decay, and social network rewiring) across five social strata (`C0..C4`). A decision layer (`mock-weighted-v1`, `mock-weighted-v2`, `random-uniform-v1`, `jev_live`, or offline `replay`) only chooses from core-enumerated legal actions.

## Audience & operating scene

- **Primary users**: computational sociology researchers, mechanism-design experimenters, and technical reviewers inspecting simulation runs, running counterfactual perturbations, verifying replay provenance, and reading windowed structural metrics.
- **Operating mode**: `Operate` — a precision research instrument used for extended daytime desk sessions (default light theme) and dim-room / late-night analysis (dark theme), as well as 360px mobile inspection.
- **Core tasks**:
  1. Explore social stratification dynamics live in the Field (`生态场`) and step through individual avatar decisions.
  2. Audit windowed macro metrics (`N, G, Top10, Mup, Mdown, S, O, P[0..4]`) across `all / Burn-in / w1 / w2 / w3` in Overview (`宏观分析`).
  3. Inspect any agent's tenure, legal actions, strategy probabilities, core execution record, double-entry wealth ledger, and ego-network in Inspector (`个体`).
  4. Configure presets and parameters, preview `configHash` / `paramsHash`, and verify live API budget guardrails in Setup (`实验台`).
  5. Export/import verifiable offline bundles, replay logged decisions deterministically, compare twin universes / perturbation forks, and inspect `N >= 30` paired-seed forest plots in Archive (`归档`).

## Non-negotiable product & scientific guardrails

- **Zero formula duplication**: the UI only displays state and metrics computed by `src/core` and `src/app/view-model.ts`.
- **Honest scientific boundaries**:
  - Only `regime1_pyramid` and `regime2_continuum` (`N=40`, `T=10950`, `mock-weighted-v1`, `rules-v19`, `generationalMode='none'`) are frozen as `calibrated: true` under G6 D1 (two regimes + continuum).
  - Traditional `k >= 3` discrete emergence, `beta/O/eta/kappa` ablations, and real-world causal claims are **not** established; the UI must never imply them.
  - Editing any parameter of a calibrated preset immediately marks it custom/uncalibrated.
  - Single-seed A/B comparisons must be explicitly labeled descriptive (`描述性差异`) and never expose statistical significance claims; forest plots require `pairedSeeds >= 30`.
  - Terminal values must never masquerade as window means.
- **No stock red/green bias**: wealth gains/losses and class ascents/descents use neutral scientific color + directional shape channels; deaths, errors, and strata never rely on color alone.
- **Privacy & determinism**: live Jev API keys stay strictly in memory (never written to storage or bundles); `Math.random()` is forbidden everywhere; non-V8 runtimes display `nonAuthoritativeRuntime`.
- **Offline-first & mobile parity**: full mock & replay workflows operate without network access; 360px narrow viewports preserve budgeting, stepping, replay, inspection, and export.

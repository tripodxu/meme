# Stratify Design System — Strata Observatory（地层观测台）

> **Scope**: Durable visual and interaction specification for Stratify's browser client (`src/ui/**`, `index.html`). Presentation-layer only; never duplicates settlement formulas or modifies `src/core/**`, `src/decision/**`, `rulesVersion`, or hashes. For product truth and scientific boundaries see [PRODUCT.md](PRODUCT.md) and [docs/06-frontend-contract.md](docs/06-frontend-contract.md).

## 1. Visual Theme & Atmosphere

**Strata Observatory（地层观测台）** draws from USGS geological stratigraphic cross-sections, topographic survey plates, and Dieter Rams / Swiss precision instruments:

- **Information over ornament**: No hero gradients, glassmorphism blur, neon glow, drop-shadow stacks, or AI SaaS bento chrome. Hierarchy comes from `1px` / `1.5px` ink rules, crisp whitespace, typographic weight, and tabular numeric alignment.
- **Two tactile mineral surfaces** (preserving internal theme IDs `paper` and `obsidian` in `localStorage` key `stratify.settings.v1`):
  - **石灰岩 Limestone (`data-theme="paper"`, default)**: Cool limestone ground (`oklch(0.968 0.005 235)`), specimen plate surface (`oklch(0.992 0.002 235)`), deep slate ink (`oklch(0.22 0.014 255)`). Ready for direct figure export and daylight work.
  - **玄武岩 Basalt (`data-theme="obsidian"`)**: Deep volcanic basalt ground (`oklch(0.18 0.008 255)`), matte basalt surface (`oklch(0.215 0.009 255)`), cool chalk ink (`oklch(0.945 0.006 235)`). Built for extended darkroom observation without harsh pure-black glare.

## 2. Color System & Single Accent Discipline (`src/ui/styles/tokens.css`)

All UI, SVG, and Canvas colors resolve exclusively from CSS custom properties (`tokens.css` → `resolveStrataPalette()`). Hardcoded hex values in components or canvases are forbidden.

| Role                           | Limestone (`paper`)              | Basalt (`obsidian`)      | Usage                                                                                                                                                                                            |
| :----------------------------- | :------------------------------- | :----------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `--ground`                     | `oklch(0.968 0.005 235)`         | `oklch(0.18 0.008 255)`  | App shell canvas behind panels                                                                                                                                                                   |
| `--surface`                    | `oklch(0.992 0.002 235)`         | `oklch(0.215 0.009 255)` | Specimen plates, topbar, rail, Deposition Ruler                                                                                                                                                  |
| `--sunken`                     | `oklch(0.942 0.007 235)`         | `oklch(0.155 0.007 255)` | Inactive wells, disabled pills, sunken chart fields                                                                                                                                              |
| `--ink-1`                      | `oklch(0.22 0.014 255)`          | `oklch(0.945 0.006 235)` | Primary ink, axis baselines, standard primary CTA                                                                                                                                                |
| `--ink-2`                      | `oklch(0.4 0.014 255)`           | `oklch(0.78 0.008 235)`  | Secondary labels, descriptions                                                                                                                                                                   |
| `--ink-3`                      | `oklch(0.49 0.012 255)`          | `oklch(0.66 0.008 235)`  | Axis ticks, micro metadata (≥4.5:1 AA on surface)                                                                                                                                                |
| `--rule` / `--rule-2`          | `ink-1 / 0.11` & `0.22`          | `ink-1 / 0.11` & `0.22`  | Structural hairlines & section rules                                                                                                                                                             |
| `--now` (**Single Accent**)    | `oklch(0.68 0.175 48)`           | `oklch(0.73 0.165 50)`   | **Survey-Orange**: reserved exclusively for "Now & Active Instrument" (Start CTA, active rail rule, Deposition Ruler playhead, synchronized crosshair, focused avatar ring, selected action bar) |
| `--ok` / `--warn` / `--danger` | Mineral sage / ochre / iron-rust | Brightened dark variants | System status only — **never** red/green stock coding for wealth or class changes (`06 §10`)                                                                                                     |

## 3. Five-Strata Three-Channel Encoding (`src/ui/strata/`)

Every social class `C0..C4` is encoded across **three orthogonal channels** so colorblind viewers and grayscale printouts remain 100% distinguishable:

| Stratum | Rock Name          | Mineral Color (`--c0..--c4`) | Lithology Pattern (`lithology.ts`)   | Drawn Vector Glyph (`glyph.ts`) |
| :------ | :----------------- | :--------------------------- | :----------------------------------- | :------------------------------ |
| `C0`    | 页岩 (Shale)       | Slate grey                   | Horizontal dashed bedding (`lith-0`) | Hollow circle `○`               |
| `C1`    | 粉砂岩 (Siltstone) | Celadon green                | Stippled sand grains (`lith-1`)      | Filled triangle `△`             |
| `C2`    | 灰岩 (Limestone)   | Mineral blue                 | Offset masonry blocks (`lith-2`)     | Filled square `□`               |
| `C3`    | 片岩 (Schist)      | Slate violet                 | Wavy foliation (`lith-3`)            | Filled diamond `◇`              |
| `C4`    | 金矿脉 (Gold Vein) | Ochre gold                   | 45° ore cross-hatching (`lith-4`)    | 5-point star `☆`                |

Both SVG (`<defs>` mounted once in app shell, referenced via `url(#lith-c)`) and Canvas 2D (`createCanvasLithologyPattern`) share identical geometry from `src/ui/strata/lithology.ts`.

## 4. Typography & Numeric Precision (`src/ui/styles/fonts.css`)

- **UI Latin & Numerals**: Self-hosted variable `Atkinson Hyperlegible Next` (`400..700`, SIL OFL, `src/ui/assets/fonts/`) paired with clean CJK fallbacks (`HarmonyOS Sans SC`, `PingFang SC`, `Noto Sans SC`, `Source Han Sans SC`, `Microsoft YaHei UI`).
- **Data / Formulas / Hashes / Ticks**: Self-hosted variable `Atkinson Hyperlegible Mono` (`400..600`, slashed `0`, unmistakable `1/I/l`).
- **Zero-CLS numerals**: Global `font-variant-numeric: tabular-nums lining-nums` on `body` and `.mono`.
- **Scale**: `--t-micro` (`11px`), `--t-xs` (`12px`), `--t-sm` (`13px`), `--t-md` (`14px`), `--t-lg` (`16px`), `--t-xl` (`22px`), `--t-num` (`30px`).

## 5. Layout, Corner Grammar & Signature Components

- **App Shell (3-band instrument frame)**:
  1. **52px Topbar (`.command-hud`)**: Brand strata mark + active dossier (`seed` + calibration diamond), centered transport (`开始 Space` in Survey-Orange, `暂停`, `+1`, `决策步`, stop, reset, `1×/5×/20×/Max` detent switch), right 13-state vector status beacon + `Ctrl K` + Limestone/Basalt toggle.
  2. **72px Left Navigation Rail (`.nav-rail`)**: Single unified 5-workspace entry (`1` 生态场, `2` 宏观分析, `3` 个体, `4` 实验台, `5` 归档) with `<kbd>` hints and `2px` Survey-Orange active rule; converts to a `54px` bottom tab bar below `760px`.
  3. **60px Deposition Ruler (`.timeline-bar` / `src/ui/components/deposition-ruler.ts`)**: Persistent bottom geological core timeline rendering live stacked `P[0..4]` shares from `snapshot.stats`, burn-in diagonal hatch (`0..365`), clickable `w1 / w2 / w3` evaluation window brackets, clickable periodic snapshot notches, Survey-Orange playhead, and copyable `cfg` / `pop` hash chips + `声明范围` modal.
- **Corner & Rule Grammar**: Strict `2px` radius (`--r: 2px`) on controls, badges, and keycaps; `0px` radius on ruled structural sections (`.card`, `.fingerprint-bar`, `.choice-grid`). Zero `3px` colored left borders on cards or toasts.
- **Drill Core Strip (`renderDrillCoreStrip`)**: Horizontal lithology bar showing an agent's lifelong stratum history with vertical transition lines and event ticks, used in both the Field drawer and Inspector top banner.

## 6. Five Workspaces

1. **生态场 (`src/ui/workspaces/sandbox.ts`, `src/ui/arena/living-canvas.ts`)**: Full-bleed 5-strata cross-section Canvas (log wealth / relationship constellation layouts, lithology left swatches with click-to-highlight stratum filter, target-colored dashed ascend thresholds, right stratigraphic column with collision-avoided labels and correlation wedges, in-canvas duel preview tags), non-blocking Tick-0 Quick-Start strip & Legend popover, horizontal 4-column ruled decision tray with aligned `1–4` shortcuts & Last-Turn Outcome Recap, End-of-Run Epilogue Card, and collapsible right drill-core drawer.
2. **宏观分析 (`src/ui/workspaces/overview.ts`, `src/ui/charts/**`)**: Ruled 8-scalar Fingerprint Bar, single unified ghost-strata empty state before Tick 1 (and contextual guidance card when a long-horizon window is not yet reached), 8/4 lead row pairing the lithology-hatched Strata Stack (+ Alive `N` lower track) with the 5-axis Range Strip (mean dot + observed min/max band), standalone theme-resolved `.svg` figure export on every chart card, and synchronized-crosshair small-multiples (Wealth + Lorenz, Openness/E, Mobility, Network, Flow Ribbon/Matrix, Competition, Deaths + mineral-toned Remaining Life histogram, Phase Portrait, Action telemetry, bounded 500-event audit stream).
3. **个体 (`src/ui/workspaces/inspector.ts`)**: Persistent-focus searchable roster (no focus loss on live updates) with 1-click clear, quick-filter chips, `↑/↓` keyboard traversal, and zero-result recovery; top Drill Core banner with 1-click Field locate, Vital & Class Tenure hairline ledger, single-day recipe & 3-part ascent bar, horizontal Decision X-Ray probability distribution with Survey-Orange selected bar and desensitized JSON disclosure, accounting ledger with SVG direction glyphs, and Ego-Network.
4. **实验台 (`src/ui/workspaces/setup.ts`)**: 3-column layout (auto-expanding section anchor rail + 3-tier presets, instant parameter search, & 7-group parameters + sticky engineering title-block preflight cockpit with top launch bar & copyable hash chips). Presets visually separate **G6 D1 calibrated specimens** (`regime1_pyramid`, `regime2_continuum`) from **uncalibrated ablations** (compact table rows) and **uncalibrated demos**, with inline `.field.is-error` validation, deterministic seed stepper, and live-scale cost guardrails.
5. **归档 (`src/ui/workspaces/replay.ts`, `src/ui/workspaces/manager.ts`)**: Offline bundle drag-and-drop & file import/export, tick-by-tick replay, twin-universe paired audit table with full-width `.guardrail-strip` (forbidding significance inference below 30 paired seeds) & divergence step prompt, SVG delta arrows + magnitude bars, paired-batch Forest Plot, IndexedDB v3 chunk ledger, storage quota, copyable SHA-256 hashes, and Limestone/Basalt theme switcher.

## 7. Motion & Accessibility Guardrails

- **Single authored motion moment**: Curved ascend/descend trails and competition arcs in `LivingArenaCanvas`, strictly bypassed when `prefers-reduced-motion: reduce` is active.
- **Micro-feedback**: `160ms` cubic-bezier transitions on color/background/border only; zero layout-property (`width`/`height`) CSS transitions.
- **Keyboard & Focus**: Global `1–5`, `Space`, `N`, `E`, `Ctrl/Cmd+K` (guarded inside form fields), `2px` Survey-Orange `:focus-visible` ring, `.skip-link`, `aria-label` on all SVG charts and canvases.
- **Responsive**: Zero horizontal overflow and zero element clipping across `1440px`, `1024px`, `768px`, `390px`, and `360px` (`minmax(0, 1fr)` grid tracks throughout); zero capability stripped on mobile.
- **Scientific claims**: All `G6` / rule-version / boundary copy is sourced exclusively from `src/ui/copy/claims.ts` (enforced by `test/unit/ui/claims.test.ts`).

# 0112 R5 全量 10 项探索战役终版收口与前端「地层观测台」分支整合

- 日期：2026-11-30
- 关联：[R5 终版研究报告](../research/2026-11-30-r5-campaign-final-report.md)、[R5 战役计划](../plans/r5-campaign.md)、[0109](0109-r5-campaign-hardening-and-restart.md)、[0110](0110-deploy-refresh-and-r5-wave-a.md)、[0111](0111-frontend-strata-redesign.md)
- 影响：归档 R5 全部 10 项实验（3,680 任务 / 4,160 次仿真）的终版研究报告与离线校验哈希；将 `feat/frontend-strata-redesign`（`33b1993`，[changes/0111](0111-frontend-strata-redesign.md)）无冲突 fast-forward 合入 `zcodes11.4` 并完成全量本地门禁复核。**无核心规则、`schemaVersion`、数据库迁移、预设冻结状态或 golden 哈希变更**。

## 1. R5 战役全量完成、跨机无缝续跑与 10/10 离线逐位复算

1. **全量完成与执行溯源**：
   - 自 2026-11-24 以 `r5-prereg-v2` 重启（[changes/0109](0109-r5-campaign-hardening-and-restart.md)）起，上海 VPS（`lhsh`，Node `v22.23.4`）完成了任务 1–3,651（含 Wave A 6 项、Wave B 3 项全量及 `r5-scale-n3000` 前 151/180）；
   - 因 `lhsh` 宿主机于 2026-11-29 17:00 CST 停服，停服前完整备份并迁移全部 `out/r5/` 与构建产物至远程 Linux VPS `1xu`（Node `v22.23.3`，同 x86_64 V8 12.4 运行时线），自动续跑剩余 29 个 `r5-scale-n3000` 分片（`F-share30-w60` `r5-scale-s002..s030`），于 `2026-11-29T12:22:45Z` 零中断收官。
   - 精确统计：全部 10 项实验合计 **`3,680 / 3,680` 任务（`4,160` 次完整仿真）**，**`0` 例策略失配、`0` 例无效配对、`1` 例灭绝**（`r5-horizon` `T=21900` `A-share100-w0/s004` 高龄尾效应）。
2. **本地离线复算逐位一致（`10/10 BITWISE_MATCH`）**：
   - 将全量 `out/r5/` 拉回本地归档（受 `out/` 50 MiB 入库上限约束保持 gitignored），对全部 10 项实验执行 `node scripts/r5-campaign.mjs --analyze <exp>`，全部 `result.json` 与远程产出 SHA-256 逐位一致：

| 实验 ID            | 任务数 | `prereg.designHash`（SHA-256）                                     | `result.json` SHA-256                                              |
| :----------------- | -----: | :----------------------------------------------------------------- | :----------------------------------------------------------------- |
| `r5-phase-n200`    |    900 | `98ed6a9a30a4d2b03cc94536660dd3af5ef1a42faf3a4122412645c33e26cbd8` | `199cdc3928178c18c91e2026a526e1ac9f85d76485160ea9c47772fdaf0395ff` |
| `r5-robust-c`      |    540 | `84292d7d732efeb6bd83f528d46cb87bcaf7443f4d21a2e5476f93944e54089d` | `80bbb13ac9ed8bb54196a61805ee922a1491a58c0e7d901716aa9fc5b3ae9ad9` |
| `r5-robust-policy` |    540 | `e2765901828c9641312be7174bc80374da675bb2b5350e18cede513b58f0ea36` | `478600fddf047fa941d9ace4d3904d71d1a48e4e608a543be7bd75d94953809e` |
| `r5-horizon`       |    360 | `c87b3c7fca45b9cada92f38b80f17f8e09172c0c25d508cba074ecffd5fe66a6` | `c26cc1816efeef0a0bddc577982e6173f316609aa56e6da060c653e7b0368079` |
| `r5-scale-n200`    |    180 | `e3fa6cc1e08b075acb20eaeb6a08448b0038bb1fbfdd55322c1207a75a2fa649` | `55e27d05cc871ce22d1b8dfcf1c1a986d4370b01cc60d5175aa6929d51020d28` |
| `r5-pert-n200`     |    300 | `6d65f7f4d811b0dd1e6e7efab6f7a036e360d5db948c20ec45bf2253c9f37480` | `f39c22e1f0b797823f5290d16334c034c3270fa1734c982c23a989ae6367b99e` |
| `r5-gen-n1000`     |    320 | `183776d749f28ff2ab01a8b0287f1347c4ca550348724984aa3befa27df23067` | `feb5aeb61c5300c892ee32b8fe45967ebc6e69da127b9e032e74252db400880e` |
| `r5-scale-n1000`   |    180 | `1badf0a457b4d666e471cd347ceca9a8630f2820a070131b7067c04d260480a3` | `2aeb554d34569e268f87800a966a3d2122ef40a85ad829029f739c78f65948cc` |
| `r5-pert-n1000`    |    180 | `30876566b59b21c67edd3773910ac69e6217e7e8dac6be15bd9387995c6c38a5` | `b450b3976cb749b80a120b47182c0f58656fcc3c455998e195528dc6af6b94e2` |
| `r5-scale-n3000`   |    180 | `b7b3e373dcd147374637dece26b1b72921dc5143250c35d3184b4284af0f231b` | `df2b55d8092a0ae3850054300c80f3c3fe94d5396a45790db3ec57062584e212` |

3. **终版核心科学结论（详表见 [2026-11-30 R5 终版研究报告](../research/2026-11-30-r5-campaign-final-report.md)，全部为 exploratory）**：
   - **Q1 二维相图**：`w ≥ 15` 内无第三盆地，为平滑连续统；仅 `(share ≤ 0.85, w = 0)` 边界出现倒金字塔簇（`117/120`、`ARI min=0.6622`），正式跳过大号 E7 `r5-phase-n1000`。
   - **Q2 跨规模/时程/阶级数/策略稳健性**：两体制（`A` vs `B–F`）在 `N=200→3000`（`sil 0.657→0.793`、`TV(A,B)≈0.593`）、`C=4/6/8`、`T=21900` 与三策略下全 `ARI=1.000`；`N=3000` 稀疏 6 格点出现 `k=3 [30,60,90]`（`ARI=1.000, sil=0.6207`）被交叉证伪为**大样本方差按 $1/\sqrt{N}$ 收缩对平滑连续统的离散切片伪影**，非第三相态。
   - **Q3 代际通道（`r5-gen-n1000`）**：`T=10950` `k=3 ARI=0.5099 < 0.70, sil=0.3495 < 0.35`、`T=14600` `ARI=0.4800`，全部 8 单元保持高流动开放（`Mup=0.90–0.96, O=0.87–0.91`）；`classInheritance=1.0` 仅抵消 `G1-replace` 新生儿落 `C0` 偏移（相对 `G0-none` 仅 `TV=0.0352`），`bequest`/`talent` 效应可忽略，ADR 0009 正式记负结果。
   - **Q4 微扰边界**：`N=200` 至 `M=1` 吸收 `100% / 96.7%`，`N=1000` 至 `M=0.1` 吸收 `100% / 96.7%`，未触发 `< 0.95` 临界失稳阈值。
   - **科学边界不变**：G6 D1（「2 体制 + 连续统」）保持已收口状态（`changes/0107–0108`），传统 `k≥3` 仍未通过，严禁将 `N=3000` 切片伪影表述为「三态涌现」。

## 2. 前端「地层观测台」重构分支整合回 `zcodes11.4`

- 在 `zcodes11.4` 上执行 `git merge --ff-only feat/frontend-strata-redesign`，将提交 `33b1993`（42 个文件，含 `DESIGN.md`、`PRODUCT.md`、`docs/changes/0111-frontend-strata-redesign.md`、`src/ui/**`、`test/unit/ui/strata.test.ts`）零冲突合入主工作分支。
- **线上部署边界说明**：本次仅完成代码分支整合与本地全量验证；线上 Preview（`https://stratify.logicc.top`，版本 `774c12e9`）与 Production（`https://stratify-prod.logicc.top`，版本 `d7ccfae6`）仍运行 2026-11-25 刷新版本（`changes/0110`，未含 `0111` 新前端），需后续按需执行部署刷新；P7 仍未收口。

## 3. 验证证据

- **静态门禁**：`pnpm check:docs`（222 份文档、592 条相对链接）、`pnpm check:secrets`（756 个入库文件）、`pnpm format`、`pnpm lint`（0 warning）、`pnpm typecheck`、`pnpm typecheck:core` 全部通过。
- **测试与覆盖率**：`pnpm test:coverage`（89 文件 / 948 单测通过，核心 Stmts `98.68%` / Branch `95.04%` / Funcs `98.78%` / Lines `98.85%`）、`pnpm test:coverage:runner`（948 单测通过，runner Stmts `95.17%` / Branch `84.45%` / Funcs `99.50%`）、`pnpm test:integration`（4/4 通过）、`pnpm test:e2e`（10/10 通过）、`pnpm test:e2e:browser`（Playwright Chromium 3/3 通过）。
- **构建与打包**：`pnpm build`、`pnpm build:web`（`dist-web/assets/index-BpU9fH72.js` 396.15 kB / gzip 122.28 kB + 4 份自托管 Atkinson 字体）、`wrangler deploy --dry-run`（240.34 KiB / gzip 54.09 KiB）全部通过。

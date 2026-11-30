# 0113 双环境部署刷新（上线「地层观测台」重构前端）

- 日期：2026-11-30
- 关联：[0110](0110-deploy-refresh-and-r5-wave-a.md)、[0111](0111-frontend-strata-redesign.md)、[0112](0112-r5-campaign-final-closure.md)
- 影响：基于 PR #2 CI 全绿提交 `850ad90`（含 `0111` 地层观测台前端与 `0112` R5 终版收口），刷新部署 Cloudflare Preview 与 Production 并完成公网冒烟与静态资源核验；**无核心规则、`schemaVersion`、D1 迁移、预设冻结状态或 golden 哈希变更**。

## 1. CI 核验与双环境刷新部署

1. **远端 CI 全绿核验**：`origin/zcodes11.4` 提交 `850ad90288d6abe537104f5518b4a3bfc4f10534` 触发的 PR #2 GitHub Actions CI（Run **`46389486366`**）**25/25 步骤全部通过**（耗时 `3m56s`）。
2. **Cloudflare Preview 刷新（`https://stratify.logicc.top`）**：
   - 执行 `pnpm build && pnpm build:web && pnpm deploy:preview`（首次请求 Cloudflare API 遇本地代理超时与触发器瞬断后重跑成功）；
   - 上传 8 项新增/更新静态资源（含 4 份自托管 `Atkinson Hyperlegible Next/Mono` `.woff2` 字体、`/assets/index-DS3gBms_.css` 与 `/assets/index-BpU9fH72.js`）；
   - 部署版本：**`9e59068a-813f-4eb3-b8e8-1ab15fee5534`**（Worker 启动 `1 ms`，Total Upload `240.34 KiB / gzip 54.09 KiB`）；
   - 公网冒烟 `pnpm smoke:worker --base-url https://stratify.logicc.top --runtime-version node-22.21.0`：`ok: true`（`run_b56636c3869f1c8c61d2dcff`，`health / static-index / create-run / read-run / cancel-run` 5/5 通过）。
3. **Cloudflare Production 刷新（`https://stratify-prod.logicc.top`）**：
   - 执行 `pnpm deploy:prod`（首次代理卡滞终止后重跑一次完成）；
   - 部署版本：**`86880c02-507a-4a78-b4fa-515a4dfccb3f`**（Worker 启动 `1 ms`，Total Upload `240.34 KiB / gzip 54.09 KiB`）；
   - 公网冒烟 `pnpm smoke:worker --base-url https://stratify-prod.logicc.top --runtime-version node-22.21.0`：`ok: true`（`run_f49a5d25f0028cfbfb9aa010`，5/5 通过）。
4. **线上前端产物核验**：在线拉取 Preview 与 Production 首页及所引用资源，两端均已切换至 `/assets/index-BpU9fH72.js`（`370,189` 字节）与 `/assets/index-DS3gBms_.css`，并实测包含地层观测台重构标记（`hasStrata: true`）及已冻结的 `regime1_pyramid` / `regime2_continuum` 两体制预设。

## 2. 边界声明

- 本次仅为常规部署刷新与公网基础冒烟，**不构成 P7 正式发布完成或新的科学验收**；生产 Cron 保留任务、`RUNNER_TOKEN`、R2 孤儿对象清理演练、生产真实 Jev live 代理冒烟与生产独立回放验证（`verified`）仍未执行。

# 0111 前端「地层观测台（Strata Observatory）」重构与全链路视觉自审

- 日期：2026-11-26
- 作者：Codex / Antigravity（分支 `feat/frontend-strata-redesign`）
- 关联：[DESIGN.md](../../DESIGN.md)、[PRODUCT.md](../../PRODUCT.md)、[06-frontend-contract.md](../06-frontend-contract.md)、[0083](0083-frontend-dual-surface-refactor.md)、[0084](0084-frontend-high-order-verifier-playwright.md)
- 受影响版本：**无**（`rulesVersion` 维持 `rules-v19`，`configSchemaVersion` 维持 `stratify-config-v13`，`stateSchemaVersion` 维持 `stratify-state-v5`，`promptVersion` 不变）
- 兼容性说明：完全向后兼容。`src/core/**`、`src/decision/**`、`src/runner/**` 与 `src/app/presets.ts` 均未修改；`UiStore` 与 `localStorage`（`stratify.settings.v1`）继续沿用 `paper` / `obsidian` 内部主题键名，旧配置、旧快照、旧 IndexedDB 数据与离线 Bundle 可直接读取。
- 实验可比性影响：**零影响**；所有 `configHash`、`paramsHash`、`initialPopulationHash` 与 golden 测试逐位不变，已有实验基线无需重跑。

## 1. 重构内容（纯表现层 `src/ui/**`、`index.html` 与文档）

1. **地层观测台设计系统与令牌重构（`src/ui/styles/`、`src/ui/assets/fonts/`）**：
   - 自托管可变字体 `Atkinson Hyperlegible Next` 与 `Atkinson Hyperlegible Mono`（SIL OFL，共 4 个 `.woff2`，合计 81.5 KB），配合 CJK 字体栈与全局等宽对齐数字（`tabular-nums lining-nums`），完全离线可用且无 CDN 依赖。
   - 重写 `tokens.css` 为 OKLCH **石灰岩（Limestone，`paper`）** 与 **玄武岩（Basalt，`obsidian`）** 双矿物主题，建立单一勘探橙强调色（`--now`）、`2px` 控件直角与 `0px` 规则线区块语法，彻底清除红绿股票配色、毛玻璃模糊与 3px 彩色左边框装饰。
   - 新增地层视觉原语 `src/ui/strata/{lithology,glyph,palette}.ts`：实现五阶级「矿物色 × 岩性花纹（`lith-0..4`）× 矢量几何符号（`○ △ □ ◇ ☆`）」三通道编码，统一驱动 SVG `<defs>` 与 Canvas 2D 图案。
2. **统一仪器外壳与招牌组件「沉积时间尺」（`src/ui/app.ts`、`src/ui/components/deposition-ruler.ts`）**：
   - 将原双表面切换合并为统一 52px 顶部观测指挥栏 + 72px 左侧五工作区导轨（`1–5` 快捷键，移动端 `<760px` 转为 54px 底部导航栏），切换工作区不中断仿真并自动回到顶部。
   - 落地底部 60px **沉积时间尺（Deposition Ruler）**：实时绘制 `P[0..4]` 堆叠岩芯带、0..365 预热斜纹区、可点击 `w1/w2/w3` 评估窗括号、历史周期快照刻点与勘探橙播放头。
3. **五大工作区与图表升级**：
   - **生态场（`sandbox.ts`、`living-canvas.ts`）**：彻底移除 Canvas 硬编码色值；绘制左缘岩性样带、对数财富轴（修复 `t=0` 确定性横向散开）、目标色升阶门槛虚线、右侧地层柱与对比楔形（含薄顶层标签防重叠）；将命运抉择行动卡重构为横排 4 列规则线托盘，右侧钻孔记录栏新增水平岩芯条（`renderDrillCoreStrip`）；遵守 `prefers-reduced-motion` 自动跳过轨迹插值与流光动效。
   - **宏观分析（`overview.ts`、`charts/core.ts`、`flow-ribbon.ts`、`phase-portrait.ts`）**：顶部 8 标量指纹条、Tick 0 前统一岩层空态、8/4 领衔行（岩性纹理阶级堆叠 + 下轨存活 `N` + 5 轴均值与观测极差条 `renderRangeStripChart`），同步十字线图表、折线末端直接标注防重叠，并将剩余寿命直方图映射至中性矿物色谱。
   - **个体 / 实验台 / 归档（`inspector.ts`、`setup.ts`、`replay.ts`、`manager.ts`）**：个体顶部宽幅钻孔岩芯条与 SVG 方向记账表；实验台三级分层预设（G6 D1 已校准两体制卡片 / 机制消融单行表 / 未校准演示网格）、移除冗长 `01..05` 编号并修复锚点跳转与内联校验；归档页清除装饰 Emoji，强化全宽统计护栏条与 SVG 差值幅条。
4. **文档同步**：
   - 新增根目录 [PRODUCT.md](../../PRODUCT.md) 与 [DESIGN.md](../../DESIGN.md)；
   - 更新 [docs/guides/frontend-design.md](../guides/frontend-design.md) 与 [docs/guides/web-app.md](../guides/web-app.md)。

## 2. 严格自审发现与闭环修复（Round 1 → Round 2）

通过 `npx impeccable detect --json` 静态审计、Playwright Edge 真实浏览器多视口（`1440×900`、`1024×900`、`768×900`、`390×844`、`360×740`）亮/暗双主题截图巡检，发现并一次性修复了以下 7 项问题：

1. **静态规则告警**：`workspaces.css` `.hair-fill` 存在 `transition: width` 布局属性过渡 → 已移除，`impeccable detect` 复审 `[]`（0 错误、0 警告）。
2. **移动端 390px 右侧文字裁切**：`.shell-body` 与响应式单列网格原写 `grid-template-columns: 1fr`（等价 `minmax(auto, 1fr)`）在 `.app-shell { overflow-x: clip }` 下导致部分内容右侧被裁切 → 全量改为 `minmax(0, 1fr)` 并收紧移动端顶部传输条尺寸，Round-2 实测 `390px` 与 `360px` 全五页 `docOverflow=0 / mainOverflow=0 / hudBtnsOver=0`。
3. **1440×900 生态场首屏完整度**：收紧主视口上边距与 Canvas 最大高度（`410px`），使顶栏、标题栏、生态场画布、命运抉择托盘、右侧钻孔栏与底部沉积时间尺在 `1440×900` 首屏完整呈现。
4. **右侧地层柱薄顶层标签缺失**：为 `C4` 等薄片层增加自底向上最小 `12px` 垂直防重叠排布，确保 `C4 1` 完整显示。
5. **图表纵轴标签贴近刻度 & 折线末端重叠**：`boxOf` 顶部留白由 `16px` 增至 `22px`，并在 `renderLineChart` 补齐最小 `11px` 末端标签防碰撞。
6. **剩余寿命直方图遗留红绿色条**：在 `overview.ts` 将 `remainingLifeBins` 显式映射至五阶层矿物色板。
7. **跨工作区切换滚动位置残留**：在 `StratifyApp.setSurface()` / `setTab()` 复位页面滚动至 `(0, 0)`。

## 2.5 使用者视角持续优化（交互直觉与高频科研工作流）

基于真实操作路径走查，补齐以下 8 项高频使用体验优化：

1. **生态场出牌快捷键精确对齐**：仅向可执行行动卡分配连续 `data-choice-key="1..4"` 与 `<kbd>` 编号（未达门槛的禁用升阶卡不再占号），出牌态拦截 `1–4` 防止误切工作区。
2. **实验台吸顶预检启动与内联校验闭环**：将「冻结配置并开始」「在生态场启动」「单步 +1」提至右侧吸顶预检舱（选中预设后零滚动一键启动），统一走 `validateRunConfig` 校验、自动展开报错折叠组并聚焦首个非法输入；新增确定性「换一种子」（零 `Math.random()`）与左导轨点击自动展开参数组。
3. **沉积时间尺悬停勘探与智能窗口守卫**：悬停底部沉积时间尺实时显示该时刻五地层占比与 `G / O` 读数，并与宏观分析全图十字线双向联动；短周期自动禁用越界窗口并自动回退至「全周期」，未抵达评估窗时展示单卡引导与一键切回。
4. **分叉一键直达对照与观察分叉引导**：微扰/反事实分叉后在通知条内提供「查看双宇宙对比」直达按钮，顶部 `分叉 @tX · 对比` 徽标可一键跳转归档；归档页在尚未偏离时提供「推进决策步观察分叉」按钮。
5. **个体检查器高速筛查与连续检视**：检索框内新增一键清空 `×`、快捷筛查条（`全部 / 濒危 <100% / 中高阶 C2+ / 高社交 ≥4边`）、花名册 `↑/↓` 键盘连续切换及「生态场定位」一键回跳画布。
6. **全局浮层 Esc / 外部点击自动收起**：底部快照菜单与生态场反事实菜单统一支持点击空白区与 `Esc` 关闭并维护 `aria-expanded`。
7. **命令面板扩充与 `?` 快捷键速查表**：`Ctrl+K` 补齐启停、决策步（`D`）、微扰分叉、D1 已校准预设一键载入、画布布局/钻孔栏切换与快捷键速查（`?`）。
8. **生态场易玩性闭环与科研可用性硬化**：
   - 修正 Tick 0 未启动剧本时误显「寒门跃迁」目标的错配，首屏提供非阻塞「快速开始」引导条（一键玩寒门跃迁 / 一键运行 D1 体制 I / 自由推进）与「图例」读图说明浮层；
   - 新增手动出牌「上回合结算简报」（读取权威事件流回报博弈胜负、升阶付费与周期净变动）及终局/化身离世「演进收口复盘卡」（含再玩一局、微扰分叉与前往宏观分析）；
   - 画布支持点击左侧岩层标头高亮整层成员，悬停竞争卡时在瞄准弧中点直接浮现战术胜率/损益微标，并补齐 `pointercancel` / `blur` 悬停清理；
   - 宏观图表卡片支持一键导出独立矢量图（`.svg`，自动展开当前主题 CSS 变量并内嵌五地层岩性 `<defs>`）；
   - 实验台新增参数即时搜索（自动展开并统计命中项）与可点击复制哈希；个体检查器零命中时提供「清除全部筛选」一键恢复；归档页支持拖放 `.stratify.json` 导入；弹窗补齐 `Tab / Shift+Tab` 焦点锁定，移动端表单输入字号硬化至 `16px` 防止 iOS 强制缩放。
9. **全流程真人对抗模拟 QA（9 条端到端路径）发现并闭环修复 9 项真实缺陷**：
   - 修复 `src/ui/dom.ts` 中 `h('button', { type: 'button' })` 未写入 `button.type` 导致 `<form>` 内「换一种子」「归一化」等按钮退化为 `type="submit"` 误触发表单提交与 11 条 Chromium 控制台报错的深层缺陷；
   - 修复 `setup.ts` `markFieldError` 未剥离 `validateRunConfig` 路径前缀 `$.` 导致非法输入内联标红失效的缺陷，并扩展至全部参数与向量路径；
   - 为 `<form class="setup-sections">` 启用 `noValidate = true`，彻底消除 Chromium 折叠 `<details>` 内隐藏表单项触发的 11 条 `An invalid form control with name='' is not focusable` 控制台错误；
   - 修复 `StratifyApp.updateDraft()` 未及时同步顶栏导致修改已校准预设参数后顶部仍残留「已校准 · D1」徽章的缺陷；
   - 修复 `charts/core.ts` `bounds()` 强行将 `xMin` 拉回 `0` 导致 `w1/w2/w3` 窗口及 `50–100% / 末 25%` 缩放左侧留白 75% 的可视化缺陷；
   - 在 `SandboxView` 中按事件键增量累积关键事件（跨阶、博弈、离世），根治 60+ 人口 10 tick 产生 600 条 `wealth_changed` 冲出 500 条环形缓冲区导致「上回合简报」与「终局复盘卡」丢失博弈胜负的缺陷；
   - 检查器花名册 `↑/↓` 键改为首尾循环且跳转检视自动滚动至可视区域；财富图切换改为明确双段开关；补齐移动端 `#setup-param-search` 16px 字号与窄屏画布高度压缩以完整露出出牌托盘。
10. **精雕细琢终审打磨**：
    - 堆叠面积图悬停游标由累加值升级为逐层真实占比（`C0 55% · C1 34% …`），全部时序图 `tick` 横轴改为整洁整数刻度（消除 `1.00` 尾零），柱状图/热力图/极差条/森林图/自我中心网络补齐原生 `<title>` 与键盘交互；
    - 相空间轨迹图（`O × S/G`）接入 `hoveredTick` 双向同步总线（悬停任意时序图或沉积时间尺即实时沿相空间轨迹追踪坐标环，反向悬停相空间亦同步广播），收紧 `D1 体制 II` 右缘夹紧并与 `core.ts` 统一顶距；
    - 阶层流动流带图增加低频末端 `C3/C4` 标签纵向防撞与悬停单带高亮 + 顶部实时频次/占比读数，切换按钮归入卡片顶栏操作区；
    - 沉积时间尺快照三角封装 `r=9` 透明命中圆与 `Enter/Space` 键盘可达，评估窗括号同步补齐键盘交互；`ToastStack` 增加悬停/聚焦自动暂停倒计时，防止阅读或点击「查看双宇宙对比」时提前消失；同步修正玄武岩暗房排版补偿、复选框高度与 `DESIGN.md` OKLCH 令牌表一致。

## 3. 验证与门禁证据

- 新增单元测试：[test/unit/ui/strata.test.ts](../../test/unit/ui/strata.test.ts)（覆盖岩性 `<defs>`、矢量阶级符号、主题调色板解析、沉积时间尺交互、极差条与钻孔岩芯条），`test/unit/ui/claims.test.ts` 确认零硬编码科学声明。
- 全量门禁验证（见本次提交实测输出）：`pnpm format`、`pnpm typecheck`、`pnpm typecheck:core`、`pnpm lint`（0 warning）、`pnpm check:docs`、`pnpm check:secrets`、`pnpm test`、`pnpm test:e2e`、`pnpm build:web`、`pnpm test:e2e:browser`（Playwright 真实浏览器 E2E）全部通过。
- 本次变更仅为前端表现层重构，**不构成线上部署刷新或新的科学统计验收**。

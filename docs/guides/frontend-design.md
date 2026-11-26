# Stratify（rules-v19）前端设计指南与工程架构方案

> **文档定位**：本指南与仓库根目录 [DESIGN.md](../../DESIGN.md)、[PRODUCT.md](../../PRODUCT.md) 以及 [06-frontend-contract.md](../06-frontend-contract.md)、[02-architecture.md](../02-architecture.md)、[04-jev-decision-contract.md](../04-jev-decision-contract.md) 保持一致，记录当前 **Strata Observatory（地层观测台）** 视觉系统与 `src/app` / `src/ui` 的实际工程架构。
>
> **效力说明**：本文件是派生设计指南；与 `docs/` 编号契约冲突时，以 [06-frontend-contract.md](../06-frontend-contract.md) 等编号文档为准。
>
> **相关文档**：[DESIGN.md](../../DESIGN.md) · [02 架构](../02-architecture.md) · [04 Jev 决策](../04-jev-decision-contract.md) · [05 API 与数据](../05-api-data-contract.md) · [06 前端契约](../06-frontend-contract.md) · [07 实验校准](../07-experiment-calibration.md)

---

## 一、 设计哲学与美学定调：地层观测台（Strata Observatory）

Stratify 前端不是消费级游戏动效页，也不是通用 SaaS 仪表板，而是面向计算社会学机制研究、微扰对照与可复现实验的**科学仪器级地层观测工作台**。设计汲取地质剖面图、测绘底图与精密仪表的克制语言：

- **石灰岩（Limestone）与玄武岩（Basalt）双矿物主题**（内部 `UiStore` 与 `localStorage` 仍沿用 `paper` / `obsidian` 键名以保持向后兼容）：
  - 默认 **石灰岩 (`paper`)**：温润浅石灰底色（`--ground: oklch(0.955 0.009 85)`、`--surface: oklch(0.985 0.005 85)`）配深炭墨文字与 `1px` 细规则线，适合白昼工作与论文/报告直接截图。
  - 深色 **玄武岩 (`obsidian`)**：深灰玄武岩底面（`--ground: oklch(0.145 0.009 255)`、`--surface: oklch(0.185 0.010 255)`）配温润粉笔白文字，低眩光、零霓虹发光。
- **单一勘探橙强调色（Single Accent Discipline）**：
  - 全站仅保留一处高饱和强调色 `--now`（勘探橙），专门标记「此刻与当前作用对象」：顶部「开始」主按钮、左导轨激活细竖线、底部沉积时间尺游标、图表同步十字线、生态场焦点化身环以及决策 X 光被选行动条。其余主要操作按钮使用沉稳墨色（`.btn-primary`）。
- **拒绝股票红绿偏见 + 五阶级三通道编码（严格执行 `06 §10`）**：
  - 财富增减、阶级升降、基尼系数与隔离度变化严禁套用“红涨绿跌/绿涨红跌”配色。
  - 五个阶级（`C0` 页岩 / `C1` 粉砂岩 / `C2` 灰岩 / `C3` 片岩 / `C4` 金矿脉）同时通过 **OKLCH 矿物色（`--c0..--c4`）× 岩性填充花纹（`lith-0..4`）× 矢量几何符号（`○ △ □ ◇ ☆`）** 三通道编码，色觉障碍用户与黑白打印均可 100% 区分。
- **零布局抖动与高辨识排印**：
  - 自托管可变字体 `Atkinson Hyperlegible Next` 与 `Atkinson Hyperlegible Mono`（SIL OFL，共 81.5 KB，离线可用），配合 CJK 字体栈与全局 `font-variant-numeric: tabular-nums lining-nums`，高频推进时零数字宽度抖动。

---

## 二、 令牌体系与基础原语（`src/ui/styles/` & `src/ui/strata/`）

全局令牌集中定义于 `src/ui/styles/tokens.css`，Canvas 通过 `src/ui/strata/palette.ts` 的 `resolveStrataPalette()` 实时解析主题变量，组件与画布内严禁硬编码色值：

- **样式分层（CSS `@layer`）**：`reset → tokens → base → components → shell → charts → workspaces → utilities`，由 `src/ui/styles/layout.css` 统一编排。
- **圆角与规则线语法**：按钮、徽标、键帽统一 `2px` 直角（`--r: 2px`）；规则线区块（`.card`、`.fingerprint-bar`、`.choice-grid`）采用 `0px` 直角与 `1px / 1.5px` 细线分割；全面禁止 3px 彩色左边框装饰与 `width/height` 布局过渡。
- **地层视觉原语（`src/ui/strata/`）**：
  - `lithology.ts`：同时生成全站共享 SVG `<defs>`（`#lith-0..4`、`#strata-burn`）与 Canvas `CanvasPattern`；
  - `glyph.ts`：生成矢量阶级符号、方向箭头、13 态运行状态信标与 5 层地层品牌标志；
  - `palette.ts`：向 Canvas 导出与当前主题同步的 OKLCH/hex 调色板与字体栈。

---

## 三、 全局仪器外壳与沉积时间尺（App Shell & Deposition Ruler）

整体采用 **「52px 顶部观测指挥栏 + 72px 左侧五工作区导轨 + 自适应主视口 + 60px 底部沉积时间尺」** 持久化外壳（切换工作区不中断仿真，并自动回到顶部）：

```mermaid
flowchart TB
    subgraph Header["1. 顶部观测指挥栏 (52px .command-hud)"]
        H_Left["左侧: 5层地层标志 + Stratify + 当前 seed 与校准菱形标"]
        H_Center["中央: [▶ 开始 Space] (勘探橙) [暂停] [+1] [决策步] [停止] [重置] + 1×/5×/20×/Max 挡位"]
        H_Right["右侧: 13态矢量状态信标 + Tick 读数 + Ctrl K 命令面板 + 石灰岩/玄武岩主题切换"]
    end

    subgraph Body["2. 主体视口 (72px .nav-rail + .main-viewport)"]
        Rail["统一五工作区导轨 (快捷键 1–5)\n1 生态场 | 2 宏观分析 | 3 个体 | 4 实验台 | 5 归档"]
        Main["主视口 (12列 minmax(0,1fr) 网格, 支持 360px–4K)\n移动端 <760px 导轨转为 54px 底部五段导航栏"]
    end

    subgraph Footer["3. 底部招牌组件：沉积时间尺 (60px Deposition Ruler)"]
        F_Left["窗口切档: 全周期 | Burn-in | w1 | w2 | w3"]
        F_Mid["实时 SVG 岩芯沉积带: P[0..4] 堆叠比例 + 0..365 预热斜纹 + w1/w2/w3 评估窗括号 + 快照刻点 + 勘探橙播放头"]
        F_Right["快照弹出菜单 + 策略/规则版本 + 可复制 cfg/pop 哈希 + 声明范围弹窗"]
    end

    Header --> Body --> Footer
```

### 科学声明边界（单一真相源）

所有关于 `G6` 校准状态、规则版本（`rules-v19`）与 Schema 版本的文案一律集中于 `src/ui/copy/claims.ts`（由 `test/unit/ui/claims.test.ts` 守卫禁止在其它 UI 文件硬编码）：

- `src/app/presets.ts` 仅将 D1 两体制代表预设（`regime1_pyramid`、`regime2_continuum`，`N=40, T=10950`，真实 `mock-weighted-v1`）标记为 `calibrated: true`；其余消融与演示预设一律标示未校准。
- 传统 `k≥3` 离散三态仍未通过；界面严禁把浏览器演示、单次对比或未校准预设表述为“三态涌现”或现实因果。

---

## 四、 五大平行工作区

1. **生态场（`src/ui/workspaces/sandbox.ts` + `src/ui/arena/living-canvas.ts`）**：
   - 全幅五地层剖面 Canvas 2D 画布：支持「财富阶梯（对数轴）」与「关系星群」双布局，左侧岩性样带 + 矢量阶级符号 + 动态 `E[c]`，中间节点确定性防重叠布局与目标地层色升阶门槛虚线，右侧地层柱（Stratigraphic Column）与对比楔形（薄顶层自动垂直防重叠标注）。
   - 横排 4 列规则线「命运抉择托盘」与可折叠右侧「化身钻孔记录栏」（含水平岩芯条 `renderDrillCoreStrip`、核心账目、单日积累配方、升阶三段门槛、编年史与 2×2 未校准探索卷宗）。
2. **宏观分析（`src/ui/workspaces/overview.ts` + `src/ui/charts/`）**：
   - 顶部 8 标量规则线指纹条（`N, G, Mup, Mdown, S, O, Top10, D`）；Tick 0 前展示单一统一岩层空态（避免 10 张空图表刷屏）。
   - 8/4 领衔行：左侧带岩性纹理的阶级结构堆叠图 + 下轨存活总数 `N`（防止死亡萎缩被误读为阶级上升），右侧 5 轴窗口均值与观测极差条（`renderRangeStripChart`）。
   - 下方同步十字线小多图：财富基尼/对数中位数 + 实时洛伦兹曲线、制度开放度 `O` 与动态 `E[c]`、365 日双向流动、网络结构、阶级转移流带与 5×5 矩阵切换、竞争方向与净损耗、累计死亡 + 按阶级死亡 + 矿物色系存活剩余寿命直方图、体制相空间轨迹 `O × S/G`（附 D1 参考质心）、行动分布与有界 500 条审计事件流。
3. **个体（`src/ui/workspaces/inspector.ts`）**：
   - 左侧持久化检索与筛选花名册（实时推进零焦点丢失）；右侧顶部宽幅钻孔岩芯条横幅、生存与阶级任期键值账目、决策 X 光（候选概率条 + 勘探橙选定高亮 + 脱敏 JSON 折叠）、财富变动复式账本与自我中心关系网。
4. **实验台（`src/ui/workspaces/setup.ts`）**：
   - 三栏结构：左锚点导轨 + 中部三级分层预设（已校准 D1 两体制卡片 / 机制消融单行表格 / 未校准演示网格）与七大参数组（含内联错误校验与实时公式微图）+ 右侧吸顶工程标题栏式预检舱（`configHash`、`paramsHash`、默认差异路径、工时估算与科学适用边界折叠）。
5. **归档（`src/ui/workspaces/replay.ts` + `src/ui/workspaces/manager.ts`）**：
   - 离线 Bundle 导入/导出、逐帧回放与历史快照跳转；双宇宙配对审计表配备全宽统计护栏横幅（`<30` 配对种子严禁推断显著性），支持 `>=30` 配对种子批次森林图导入；下方集成 IndexedDB v3 分块快表、浏览器存储配额估算、失败诊断包导出与石灰岩/玄武岩主题切换。

---

## 五、 目录结构与工程不变量

```text
src/
├── app/                          # 调度与视图模型层（零 DOM 依赖、零规则公式复制）
│   ├── run-controller.ts         # 12/13 态状态机、时间片调度、微扰克隆与快照回放
│   ├── view-model.ts             # 窗口统计、KPI、洛伦兹、剩余寿命、个体机制拆解
│   ├── presets.ts                # 预设注册表（含 G6 D1 两体制冻结预设与消融对照）
│   ├── idb-store.ts              # IndexedDB v3 分块原子读写
│   └── export-bundle.ts          # 离线 Bundle 序列化、哈希校验与导入
└── ui/                           # 纯视图层（原生 TypeScript + DOM / SVG / Canvas）
    ├── assets/fonts/             # 自托管 Atkinson Hyperlegible Next/Mono (.woff2)
    ├── strata/                   # lithology.ts / glyph.ts / palette.ts 地层原语
    ├── styles/                   # fonts / tokens / base / components / shell / charts / workspaces / layout
    ├── copy/claims.ts            # 科学声明边界单一真相源
    ├── components/               # deposition-ruler / chart-frame / icon / modal / command-palette / toast
    ├── arena/living-canvas.ts    # 地层剖面生态场画布
    ├── charts/                   # core / lttb / crosshair / flow-ribbon / phase-portrait / mechanism-mini / sparklines
    ├── workspaces/               # sandbox / overview / inspector / setup / replay / manager
    └── app.ts                    # 持久化应用外壳、快捷键与渲染协调器
```

- **零公式复制**：UI 仅消费 `src/core` 与 `src/app/view-model.ts` 只读计算结果。
- **零 `Math.random()`**：画布初始排布、相位和碰撞分离均使用确定性黄金分割相位与索引（由 ESLint 门禁强制检查）。
- **性能与无障碍**：LTTB 像素级降采样、有界 500 条事件流、`prefers-reduced-motion` 自动降级动效、`1440px–360px` 全断点零横向溢出与零裁切。

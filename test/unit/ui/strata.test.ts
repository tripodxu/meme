// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';

import { createDemoConfig } from '../../../src/core/config/defaults.js';
import type { ControllerSnapshot } from '../../../src/app/types.js';
import { StratifyApp } from '../../../src/ui/app.js';
import {
  renderLineChart,
  renderRangeStripChart,
  renderStackedArea,
} from '../../../src/ui/charts/core.js';
import { hoveredTick } from '../../../src/ui/charts/crosshair.js';
import { renderFlowRibbon } from '../../../src/ui/charts/flow-ribbon.js';
import { renderDrillCoreStrip } from '../../../src/ui/charts/mechanism-mini.js';
import { renderPhasePortrait } from '../../../src/ui/charts/phase-portrait.js';
import { chartFrame, serializeStandaloneSvg } from '../../../src/ui/components/chart-frame.js';
import { DepositionRuler } from '../../../src/ui/components/deposition-ruler.js';
import { ToastStack } from '../../../src/ui/components/toast.js';
import {
  brandMarkSvg,
  classGlyph,
  directionGlyph,
  statusGlyph,
} from '../../../src/ui/strata/glyph.js';
import {
  BURN_IN_PATTERN_ID,
  STRATA_META,
  createSharedLithologySvg,
  stratumPatternUrl,
} from '../../../src/ui/strata/lithology.js';
import { resolveStrataPalette } from '../../../src/ui/strata/palette.js';

function makeSnapshot(overrides: Partial<ControllerSnapshot> = {}): ControllerSnapshot {
  return {
    runId: 'local-test-01',
    status: 'paused',
    tick: 400,
    totalTicks: 1460,
    seed: 'strata-unit-seed',
    policy: 'mock-weighted-v1',
    promptStyle: 'neutral',
    config: null,
    configHash: 'sha256:abcdef0123456789',
    paramsHash: 'sha256:1234567890abcdef',
    initialPopulationHash: 'sha256:fedcba9876543210',
    aliveCount: 40,
    cumulativeDeaths: 2,
    endReason: null,
    failure: null,
    issues: [],
    snapshotTick: 365,
    replay: null,
    forkProvenance: null,
    latestStats: null,
    stats: [
      {
        tick: 0,
        aliveCount: 40,
        deathCount: 0,
        classCounts: [16, 12, 7, 4, 1],
        gini: 0.25,
        medianValue: 12,
        topWealthShare: 0.28,
        mUp: 0.02,
        mDown: 0.01,
        openness: 0.6,
        segregation: 0.12,
        edgeCount: 90,
        avgDegree: 4.5,
        crossClassEdgeShare: 0.35,
        connectedComponents: 1,
        fallbackRate: 0,
        competitionLoss: 10,
        competitionGain: 7,
        eByClass: [1, 1.5, 2.2, 3.2, 4.5],
        flowMatrix: [],
      },
      {
        tick: 399,
        aliveCount: 38,
        deathCount: 0,
        classCounts: [14, 12, 7, 3, 2],
        gini: 0.36,
        medianValue: 48,
        topWealthShare: 0.34,
        mUp: 0.08,
        mDown: 0.03,
        openness: 0.65,
        segregation: 0.18,
        edgeCount: 84,
        avgDegree: 4.4,
        crossClassEdgeShare: 0.31,
        connectedComponents: 1,
        fallbackRate: 0,
        competitionLoss: 18,
        competitionGain: 12,
        eByClass: [1, 1.5, 2.2, 3.2, 4.5],
        flowMatrix: [],
      },
    ],
    decisions: [],
    decisionsTruncated: false,
    events: [],
    executions: [],
    availableSnapshotTicks: [0, 365],
    decisionProgress: null,
    avatarId: null,
    avatarInteractive: false,
    pendingAvatarPrompt: null,
    generation: 1,
    ...overrides,
  };
}

describe('Strata Observatory 地层原语与核心可视化', () => {
  it('共享岩性 <defs> 包含全部五地层纹理与预热斜纹', () => {
    const svg = createSharedLithologySvg();
    expect(STRATA_META).toHaveLength(5);
    for (let c = 0; c < 5; c += 1) {
      expect(svg.querySelector(`#lith-${c}`)).not.toBeNull();
      expect(stratumPatternUrl(c)).toBe(`url(#lith-${c})`);
    }
    expect(svg.querySelector(`#${BURN_IN_PATTERN_ID}`)).not.toBeNull();
  });

  it('五阶级几何符号、方向三角、12 态徽标与品牌标志均输出有效 SVG', () => {
    for (let c = 0; c < 5; c += 1) {
      const g = classGlyph(c, 12);
      expect(g.tagName.toLowerCase()).toBe('svg');
      expect(g.children.length).toBeGreaterThan(0);
    }
    for (const dir of ['up', 'down', 'both', 'flat'] as const) {
      expect(directionGlyph(dir).children.length).toBeGreaterThan(0);
    }
    const statuses: readonly ControllerSnapshot['status'][] = [
      'idle',
      'validating',
      'invalid',
      'ready',
      'running',
      'awaiting_decision',
      'settling_tick',
      'paused',
      'cancelling',
      'cancelled',
      'completed',
      'failed',
      'replaying',
    ];
    for (const st of statuses) {
      expect(statusGlyph(st).children.length).toBeGreaterThan(0);
    }
    expect(brandMarkSvg().querySelectorAll('rect').length).toBe(5);
  });

  it('石灰岩与玄武岩双主题解析各自独立的五阶级调色板', () => {
    document.documentElement.dataset['theme'] = 'paper';
    const light = resolveStrataPalette('paper');
    document.documentElement.dataset['theme'] = 'obsidian';
    const dark = resolveStrataPalette('obsidian');
    expect(light.classes).toHaveLength(5);
    expect(dark.classes).toHaveLength(5);
    expect(light.surface).not.toBe(dark.surface);
    expect(light.classes[0]).not.toBe(dark.classes[0]);
  });

  it('沉积时间尺渲染地层堆叠、预热斜纹、评估窗括号并响应快照跳转与窗口点击', () => {
    const onSelectWindow = vi.fn();
    const onJumpSnapshot = vi.fn();
    const ruler = new DepositionRuler({ onSelectWindow, onJumpSnapshot });
    ruler.update(makeSnapshot(), 'w1');

    const svg = ruler.root.querySelector('svg.deposition-svg');
    expect(svg).not.toBeNull();
    // 五阶级堆叠 path 均存在
    expect(svg?.querySelectorAll('path').length).toBeGreaterThanOrEqual(5);
    // 预热斜纹被引用
    expect(svg?.innerHTML).toContain(`url(#${BURN_IN_PATTERN_ID})`);
    // 评估窗括号点击触发回调
    const winBracket = svg?.querySelector('.ruler-win-bracket');
    expect(winBracket).not.toBeNull();
    winBracket?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(onSelectWindow).toHaveBeenCalledTimes(1);
    // 快照刻度点击触发回调
    const snapNotch = svg?.querySelector('.ruler-snap-notch');
    expect(snapNotch).not.toBeNull();
    snapNotch?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(onJumpSnapshot).toHaveBeenCalledWith(0);
    ruler.destroy();
  });

  it('五维点+范围条与个体岩芯条正常渲染且无 NaN', () => {
    const rangeSvg = renderRangeStripChart([
      {
        label: '财富基尼',
        symbol: 'G',
        domainMin: 0,
        domainMax: 1,
        mean: 0.412,
        observedMin: 0.35,
        observedMax: 0.45,
        display: '0.412',
      },
      {
        label: '网络隔离',
        symbol: 'S',
        domainMin: -1,
        domainMax: 1,
        mean: null,
        observedMin: null,
        observedMax: null,
        display: '—',
      },
    ]);
    expect(rangeSvg.querySelectorAll('circle').length).toBe(1);
    expect(rangeSvg.innerHTML).not.toContain('NaN');

    const coreEl = renderDrillCoreStrip(
      [
        { tick: 0, classIndex: 0, kind: 'born', label: '出生' },
        { tick: 200, classIndex: 1, kind: 'ascend', label: '升至 C1' },
      ],
      400,
      1,
    );
    expect(coreEl.querySelectorAll('rect').length).toBeGreaterThanOrEqual(4);
    expect(coreEl.innerHTML).toContain('url(#lith-0)');
    expect(coreEl.innerHTML).toContain('url(#lith-1)');
  });

  it('沉积时间尺响应 hoveredTick 联动显示实时地层占比与 G/O 读数', () => {
    const ruler = new DepositionRuler({
      onSelectWindow: vi.fn(),
      onJumpSnapshot: vi.fn(),
    });
    ruler.update(makeSnapshot(), 'all');
    const tip = ruler.root.querySelector<HTMLElement>('.ruler-hover-tip');
    expect(tip?.hidden).toBe(true);

    hoveredTick.set(399);
    expect(tip?.hidden).toBe(false);
    expect(tip?.textContent).toContain('t 399');
    expect(tip?.textContent).toContain('G 0.360');
    expect(tip?.textContent).toContain('O 0.650');

    hoveredTick.set(null);
    expect(tip?.hidden).toBe(true);
    ruler.destroy();
  });

  it('ToastStack 支持行内动作按钮并在点击后执行回调与自动收起', () => {
    const stack = new ToastStack();
    const onAction = vi.fn();
    stack.push('已分叉平行宇宙', 'ok', 0, { label: '查看双宇宙对比', onClick: onAction });
    const btn = stack.el.querySelector<HTMLButtonElement>('.toast-action-btn');
    expect(btn?.textContent).toBe('查看双宇宙对比');
    btn?.click();
    expect(onAction).toHaveBeenCalledTimes(1);
    expect(stack.el.querySelectorAll('.toast').length).toBe(0);
  });

  it('使用者体验：实验台吸顶预检启动、确定性换种、快捷键速查与检查器快捷筛选/方向键切换', async () => {
    document.body.innerHTML = '<div id="app"></div>';
    const root = document.getElementById('app')!;
    const app = new StratifyApp();
    app.draftConfig = createDemoConfig({
      population: { initialPopulation: 10 },
      schedule: { totalTicks: 8, statsStride: 1, snapshotStride: 2 },
      decision: { interval: 2 },
    });
    app.draftSeed = 'ux-seed-009';
    app.mount(root);

    // 1. 实验台：主启动按钮位于吸顶预检舱，且「换一种子」确定性递增编号
    app.setTab('setup');
    const stickyLaunch = root.querySelector('.sticky-cockpit .preflight-launch-main');
    expect(stickyLaunch?.textContent).toBe('冻结配置并开始');
    const stepSeedBtn = [...root.querySelectorAll('button')].find(
      (b) => b.textContent === '换一种子',
    );
    expect(stepSeedBtn).toBeDefined();
    stepSeedBtn?.click();
    expect(app.draftSeed).toBe('ux-seed-010');

    // 2. 快捷键速查表（? 打开，Esc 关闭）
    window.dispatchEvent(new KeyboardEvent('keydown', { key: '?', bubbles: true }));
    expect(document.querySelector('.shortcuts-dialog-backdrop')).not.toBeNull();
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(document.querySelector('.shortcuts-dialog-backdrop')).toBeNull();

    // 3. 推进至决策步，校验检查器清空检索、快捷筛选与键盘 ↓ 连续切换
    await app.stepDecision();
    app.setTab('inspector');
    const firstSelected = app.selectedAgentId;
    const listBox = root.querySelector<HTMLElement>('.agent-list');
    listBox?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    expect(app.selectedAgentId).not.toBe(firstSelected);

    const search = root.querySelector<HTMLInputElement>('#agent-search')!;
    search.value = 'a-0000';
    search.dispatchEvent(new Event('input', { bubbles: true }));
    const clearBtn = root.querySelector<HTMLButtonElement>('.search-clear-btn')!;
    expect(clearBtn.hidden).toBe(false);
    clearBtn.click();
    expect(search.value).toBe('');
    expect(clearBtn.hidden).toBe(true);

    // 4. 分叉后顶部产生可点击「对比」入口
    app.forkFocusedAgent(0.0001);
    const forkPill = root.querySelector<HTMLButtonElement>('.badge-clickable');
    expect(forkPill?.textContent).toContain('对比');
    forkPill?.click();
    expect(app.activeTab).toBe('replay');
  });

  it('生态场出牌托盘仅对可执行卡分配连续快捷键，避免禁用升阶卡占号导致按 2/3 错位', async () => {
    document.body.innerHTML = '<div id="app"></div>';
    const root = document.getElementById('app')!;
    const app = new StratifyApp();
    app.draftConfig = createDemoConfig({
      population: { initialPopulation: 12 },
      schedule: { totalTicks: 20, statsStride: 1, snapshotStride: 5 },
      decision: { interval: 2 },
    });
    app.draftSeed = 'shortcut-align-seed';
    app.mount(root);
    app.setSurface('sandbox');
    const firstAgent = app.controller
      .getState()
      ?.society.agents.find((a) => a.alive && a.classIndex === 0);
    expect(firstAgent).toBeDefined();
    app.controller.setAvatar(firstAgent!.id, true);
    app.controller.start();

    const deadline = Date.now() + 3000;
    while (app.getSnapshot().pendingAvatarPrompt === null && Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 15));
    }
    expect(app.getSnapshot().pendingAvatarPrompt).not.toBeNull();
    app.render(false);

    // 禁用升阶卡不得持有 data-choice-key
    const disabledCard = root.querySelector('.choice-card.choice-disabled');
    expect(disabledCard?.getAttribute('data-choice-key')).toBeNull();

    // 所有可执行卡上的 data-choice-key 必须与卡片内 <kbd> 文本逐一对齐且连续
    const keyed = [...root.querySelectorAll<HTMLButtonElement>('.choice-card[data-choice-key]')];
    expect(keyed.length).toBeGreaterThanOrEqual(2);
    keyed.forEach((btn, idx) => {
      const expected = String(idx + 1);
      expect(btn.dataset['choiceKey']).toBe(expected);
      expect(btn.querySelector('kbd')?.textContent).toBe(expected);
    });

    // 按键 1 提交第 1 张卡，不会误切工作区
    window.dispatchEvent(new KeyboardEvent('keydown', { key: '1', bubbles: true }));
    expect(app.surface).toBe('sandbox');
    app.controller.pause();
  });

  it('chartFrame 独立矢量图导出内嵌岩性 defs 与样式，实验台参数检索与检查器空态一键恢复生效', async () => {
    // 1. chartFrame + serializeStandaloneSvg
    const rangeSvg = renderRangeStripChart([
      {
        label: '财富基尼',
        symbol: 'G',
        domainMin: 0,
        domainMax: 1,
        mean: 0.4,
        observedMin: 0.3,
        observedMax: 0.5,
        display: '0.400',
      },
    ]);
    const frame = chartFrame('测试图表', [rangeSvg], { definition: '测试口径' });
    expect(frame.querySelector('button[aria-label="导出 测试图表 SVG"]')).not.toBeNull();
    const standalone = serializeStandaloneSvg(rangeSvg);
    expect(standalone).toContain('xmlns="http://www.w3.org/2000/svg"');
    expect(standalone).toContain('id="lith-0"');
    expect(standalone).toContain('<style>');

    // 2. Setup 参数即时检索 + Inspector 零结果恢复
    document.body.innerHTML = '<div id="app"></div>';
    const root = document.getElementById('app')!;
    const app = new StratifyApp();
    app.draftConfig = createDemoConfig({
      population: { initialPopulation: 8 },
      schedule: { totalTicks: 6, statsStride: 1, snapshotStride: 2 },
      decision: { interval: 2 },
    });
    app.mount(root);

    // 首屏 Tick 0 显示快速开始引导条（不误显示未启动剧本目标）
    expect(root.querySelector('.quickstart-strip')).not.toBeNull();

    // 实验台即时搜索参数
    app.setTab('setup');
    const paramSearch = root.querySelector<HTMLInputElement>('#setup-param-search')!;
    expect(paramSearch).not.toBeNull();
    paramSearch.value = 'scarcity';
    paramSearch.dispatchEvent(new Event('input', { bubbles: true }));
    expect(root.querySelector('.param-search-count')?.textContent).toContain('匹配');

    // 检查器空结果出现「清除全部筛选」并可一键恢复
    app.setTab('inspector');
    const agentSearch = root.querySelector<HTMLInputElement>('#agent-search')!;
    agentSearch.value = 'does-not-exist-9999';
    agentSearch.dispatchEvent(new Event('input', { bubbles: true }));
    const resetBtn = root.querySelector<HTMLButtonElement>('.roster-empty-box button');
    expect(resetBtn?.textContent).toBe('清除全部筛选');
    resetBtn?.click();
    expect(root.querySelectorAll('.agent-list button.roster-row').length).toBe(8);

    // 3. 生态场手动出牌上回合结算简报 + 终局复盘卡
    app.setSurface('sandbox');
    app.draftConfig = createDemoConfig({
      population: { initialPopulation: 8 },
      schedule: { totalTicks: 4, statsStride: 1, snapshotStride: 2 },
      decision: { interval: 2 },
    });
    app.controller.prepare(app.draftConfig, 'epilogue-seed-01', 'mock-weighted-v1');
    const a0 = app.controller.getState()!.society.agents[0]!;
    app.controller.setAvatar(a0.id, true);
    app.controller.start();
    const waitUntil = async (fn: () => boolean): Promise<void> => {
      const end = Date.now() + 3000;
      while (!fn() && Date.now() < end) await new Promise((r) => setTimeout(r, 15));
    };
    await waitUntil(() => app.getSnapshot().pendingAvatarPrompt !== null);
    app.render(false);
    const firstTick = app.getSnapshot().pendingAvatarPrompt!.tick;
    root.querySelector<HTMLButtonElement>('.choice-accumulate')?.click();

    await waitUntil(
      () =>
        app.getSnapshot().pendingAvatarPrompt !== null &&
        app.getSnapshot().pendingAvatarPrompt!.tick > firstTick,
    );
    app.render(false);
    expect(root.querySelector('.turn-recap-strip')?.textContent).toContain('上回合');
    root.querySelector<HTMLButtonElement>('.choice-accumulate')?.click();

    await waitUntil(() => app.getSnapshot().status === 'completed');
    app.render(false);
    expect(root.querySelector('.epilogue-card')).not.toBeNull();
    expect(root.querySelector('.epilogue-card')?.textContent).toContain('单场演进收口');
  });

  it('回归护栏：窗口化折线图不强行拉回 xMin=0，实验台非法路径 $.前缀正确标红且顶栏同步降级未校准', () => {
    // 1. w1 窗口（365..471）折线图横轴起点应贴合 365，不得留白至 0
    const svg = renderLineChart([
      {
        label: 'G',
        color: 'var(--c4)',
        points: [
          { x: 365, y: 0.45 },
          { x: 471, y: 0.52 },
        ],
      },
    ]);
    const xAxisTexts = [...svg.querySelectorAll('text.chart-axis')]
      .map((el) => el.textContent)
      .slice(5);
    expect(xAxisTexts).toContain('365');
    expect(xAxisTexts).not.toContain('0');

    // 2. 实验台非法参数 $.population.initialPopulation 触发 .field.is-error，且改字段立即同步顶栏未校准
    document.body.innerHTML = '<div id="app"></div>';
    const root = document.getElementById('app')!;
    const app = new StratifyApp();
    app.mount(root);
    app.selectPreset('regime1_pyramid');
    app.setTab('setup');
    expect(root.querySelector('.hud-calib')?.textContent).toContain('已校准');

    const popInput = root.querySelector<HTMLInputElement>('#setup-population')!;
    popInput.value = '1';
    popInput.dispatchEvent(new Event('input', { bubbles: true }));
    expect(root.querySelector('.hud-calib')?.textContent).toContain('未校准');

    const launchBtn = root.querySelector<HTMLButtonElement>('.preflight-launch-main')!;
    launchBtn.click();
    expect(popInput.closest('.field')?.classList.contains('is-error')).toBe(true);
    expect(root.querySelector<HTMLFormElement>('form.setup-sections')?.noValidate).toBe(true);
    // 表单内普通按钮必须保留 type="button"，不得意外触发表单提交
    const seedStepBtn = [
      ...root.querySelectorAll<HTMLButtonElement>('form.setup-sections button'),
    ].find((b) => b.textContent === '换一种子');
    expect(seedStepBtn?.type).toBe('button');
  });

  it('精雕细琢：堆叠图悬停显示单层占比、相空间联动游标、流带防撞高亮、Toast 悬停暂停与快照键盘跳转', () => {
    // 1. 堆叠面积图悬停显示逐层占比而非累加和
    const stacked = renderStackedArea([
      { label: 'C0', color: 'var(--c0)', points: [{ x: 1, y: 0.4 }] },
      { label: 'C1', color: 'var(--c1)', points: [{ x: 1, y: 0.7 }] },
      { label: 'C2', color: 'var(--c2)', points: [{ x: 1, y: 0.9 }] },
      { label: 'C3', color: 'var(--c3)', points: [{ x: 1, y: 0.96 }] },
      { label: 'C4', color: 'var(--c4)', points: [{ x: 1, y: 1.0 }] },
    ]);
    document.body.append(stacked);
    hoveredTick.set(1);
    const stackedTip = stacked.querySelector('.chart-hover text')?.textContent ?? '';
    expect(stackedTip).toContain('C0 40%');
    expect(stackedTip).toContain('C1 30%');
    expect(stackedTip).toContain('C4 4%');
    hoveredTick.set(null);
    stacked.remove();

    // 2. 相空间轨迹图响应 hoveredTick 联动追踪环
    const snap = makeSnapshot();
    const phaseSvg = renderPhasePortrait(snap.stats, { yAxis: 'segregation' });
    document.body.append(phaseSvg);
    hoveredTick.set(400);
    const tracker = phaseSvg.querySelector<SVGGElement>('.phase-hover-tracker')!;
    expect(tracker.style.display).not.toBe('none');
    expect(tracker.querySelector('text')?.textContent).toContain('O 0.650');
    expect(tracker.querySelector('text')?.textContent).toContain('S 0.180');
    hoveredTick.set(null);
    expect(tracker.style.display).toBe('none');
    phaseSvg.remove();

    // 3. 阶层流带图：标签防撞且悬停流带实时刷新顶部读数与高亮
    const ribbonSvg = renderFlowRibbon(
      [
        [10, 4, 0, 0, 0],
        [2, 8, 2, 0, 0],
        [0, 1, 3, 1, 0],
        [0, 0, 0, 0, 0],
        [0, 0, 0, 0, 0],
      ],
      ['C0', 'C1', 'C2', 'C3', 'C4'],
    );
    const leftLabels = [...ribbonSvg.querySelectorAll('text[text-anchor="end"]')].map((el) =>
      Number(el.getAttribute('y')),
    );
    expect(leftLabels).toHaveLength(5);
    for (let i = 1; i < leftLabels.length; i += 1) {
      expect(leftLabels[i]! - leftLabels[i - 1]!).toBeGreaterThanOrEqual(11);
    }
    const band = ribbonSvg.querySelector<SVGPathElement>('.flow-ribbon-band')!;
    band.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }));
    expect(ribbonSvg.querySelector('text[text-anchor="middle"]')?.textContent).toContain('→');
    band.dispatchEvent(new MouseEvent('mouseleave', { bubbles: true }));
    expect(ribbonSvg.querySelector('text[text-anchor="middle"]')?.textContent).toContain('总转移');

    // 4. 沉积时间尺快照刻度支持透明命中圈与键盘 Enter 跳转
    const onJump = vi.fn();
    const ruler = new DepositionRuler({ onSelectWindow: vi.fn(), onJumpSnapshot: onJump });
    ruler.update(snap, 'all');
    const notch = ruler.root.querySelector<SVGGElement>('.ruler-snap-notch')!;
    expect(notch.querySelector('circle[r="9"]')).not.toBeNull();
    notch.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(onJump).toHaveBeenCalledWith(0);
    ruler.destroy();

    // 5. Toast 悬停暂停自动消失，移出后恢复倒计时
    vi.useFakeTimers();
    try {
      const stack = new ToastStack();
      stack.push('请阅读此条通知', 'info', 2000);
      const toastEl = stack.el.querySelector<HTMLElement>('.toast')!;
      vi.advanceTimersByTime(1000);
      toastEl.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }));
      vi.advanceTimersByTime(5000);
      // 悬停期间不得消失
      expect(stack.el.querySelectorAll('.toast').length).toBe(1);
      toastEl.dispatchEvent(new MouseEvent('mouseleave', { bubbles: true }));
      vi.advanceTimersByTime(1500);
      expect(stack.el.querySelectorAll('.toast').length).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });
});

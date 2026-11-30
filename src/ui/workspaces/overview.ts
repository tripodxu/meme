import type { TickStats } from '../../core/macros/tick-metrics.js';
import type { ControllerSnapshot } from '../../app/types.js';
import {
  buildKpis,
  competitionByDirection,
  eventViews,
  firstDivergenceTick,
  formatNumber,
  formatPercent,
  lorenzCurvePoints,
  remainingLifeBins,
  statsToCsv,
  summarizeWindowStats,
  type WindowAggregate,
} from '../../app/view-model.js';
import type { RangeStripItem, Series } from '../charts/core.js';
import {
  emptyChart,
  renderBarChart,
  renderHeatmap,
  renderLineChart,
  renderLorenzChart,
  renderRangeStripChart,
  renderStackedArea,
  svgEl,
} from '../charts/core.js';
import { renderFlowRibbon } from '../charts/flow-ribbon.js';
import { sampleRows } from '../charts/lttb.js';
import { renderPhasePortrait, type PhaseYAxis } from '../charts/phase-portrait.js';
import { chartFrame } from '../components/chart-frame.js';
import { icon } from '../components/icon.js';
import { badge, classStratumLabel, h, table } from '../dom.js';
import { classGlyph, directionGlyph } from '../strata/glyph.js';
import { stratumPatternUrl } from '../strata/lithology.js';
import type { StratifyApp } from '../app.js';

const CLASS_COLORS = ['var(--c0)', 'var(--c1)', 'var(--c2)', 'var(--c3)', 'var(--c4)'] as const;

/** 预降采样绘制点数上限：避免长周期每帧全量映射造成 GC 卡顿。 */
const PRE_SAMPLE_LIMIT = 520;

export function renderOverview(root: HTMLElement, app: StratifyApp): void {
  const snapshot = app.getSnapshot();
  const classCount = snapshot.config?.population.classCount ?? 5;
  const winSummary = summarizeWindowStats(snapshot.stats, app.overviewWindow, classCount);
  const zoomedRows = sliceZoomRange(winSummary.rows, app.zoomRange[0], app.zoomRange[1]);
  const plotRows = sampleRows(zoomedRows, PRE_SAMPLE_LIMIT);
  const ghostRows =
    app.importedBundle === null
      ? []
      : sampleRows(
          sliceZoomRange(
            summarizeWindowStats(app.importedBundle.stats, app.overviewWindow, classCount).rows,
            app.zoomRange[0],
            app.zoomRange[1],
          ),
          PRE_SAMPLE_LIMIT,
        );

  const zoomPresets: readonly { label: string; range: readonly [number, number] }[] = [
    { label: '全区间', range: [0, 100] },
    { label: '0–50%', range: [0, 50] },
    { label: '50–100%', range: [50, 100] },
    { label: '末 25%', range: [75, 100] },
  ];

  const divTick =
    app.importedBundle === null
      ? null
      : firstDivergenceTick(snapshot.stats, app.importedBundle.stats);

  // 顶部紧凑工具条
  const windowToolbar = h('div', { class: 'window-toolbar span-12' }, [
    h('div', { class: 'actions-row' }, [
      h('span', { class: 'muted', style: 'font-size:12px', text: '区间缩放' }),
      h(
        'div',
        { class: 'segmented', role: 'group', ariaLabel: '区间缩放' },
        zoomPresets.map((zp) => {
          const active = app.zoomRange[0] === zp.range[0] && app.zoomRange[1] === zp.range[1];
          return h('button', {
            type: 'button',
            ariaPressed: String(active),
            text: zp.label,
            onClick: () => {
              app.zoomRange = zp.range;
              app.render();
            },
          });
        }),
      ),
    ]),
    h('div', { class: 'actions-row' }, [
      ghostRows.length > 0
        ? badge(
            divTick === null ? '幽灵对照（尚未偏离）' : `幽灵对照 · 首次偏离 t${divTick}`,
            'violet',
          )
        : null,
      h(
        'button',
        {
          class: 'btn btn-sm btn-ghost',
          type: 'button',
          disabled: winSummary.rows.length === 0,
          onClick: () => downloadStatsCsv(snapshot.runId, app.overviewWindow, winSummary.rows),
        },
        [icon('download', 13), h('span', { text: '导出 CSV' })],
      ),
      h(
        'button',
        {
          class: `btn btn-sm ${app.overviewTableMode ? 'btn-primary' : 'btn-ghost'}`.trim(),
          type: 'button',
          onClick: () => {
            app.overviewTableMode = !app.overviewTableMode;
            app.render();
          },
        },
        [icon('table', 13), h('span', { text: app.overviewTableMode ? '图形视图' : '聚合数据表' })],
      ),
      h(
        'button',
        {
          class: 'btn btn-sm btn-ghost',
          type: 'button',
          onClick: () => app.setSurface('sandbox'),
        },
        [icon('layers', 13), h('span', { text: '生态场视角' })],
      ),
    ]),
  ]);

  // 1. 第一层：结构指纹条（一根规则线上的八个大数字，取代等权卡片墙）
  const fingerprintSection = h('section', { class: 'fingerprint-section span-12' }, [
    h('header', { class: 'fingerprint-head' }, [
      h('div', { class: 'card-title-line' }, [
        h('h2', { class: 'ws-title-sm', text: '结构指纹与核心指标' }),
        h('span', { class: 'chart-win-tag mono', text: winSummary.spec.shortLabel }),
      ]),
      h('div', { class: 'actions-row' }, [
        snapshot.aliveCount === 0 && snapshot.tick > 0
          ? badge('全死亡：不可用于结构判异', 'danger')
          : h('span', {
              class: 'mono muted',
              style: 'font-size:12px',
              text: `存活 ${snapshot.aliveCount} · ${snapshot.endReason ?? snapshot.status}`,
            }),
      ]),
    ]),
    fingerprintStrip(snapshot),
    h('div', { class: 'fingerprint-caption' }, [
      h('span', {
        text: `${winSummary.spec.label}（已观测 ${winSummary.sampleCount} tick）· 实时值取最新已结算 tick`,
      }),
      h('span', { text: '终局值不得冒名窗口均值' }),
    ]),
    app.overviewTableMode ? windowSummaryTable(winSummary) : null,
  ]);

  // 全页单一空态：运行前（0 tick）只出现一次地层沉积示意空态，消灭十一个虚线空框
  if (snapshot.stats.length === 0) {
    root.append(windowToolbar, fingerprintSection, unifiedEmptyStage(app));
    return;
  }

  // 若已运行但尚未抵达所选窗口（如长实验刚跑 50 tick 却选了 w1），给出明确指引而非十张空白图
  if (winSummary.sampleCount === 0 && app.overviewWindow !== 'all') {
    root.append(
      windowToolbar,
      fingerprintSection,
      h('section', { class: 'strata-empty-stage span-12' }, [
        h('div', { class: 'strata-empty-copy' }, [
          h('strong', {
            text: `当前进度 Tick ${snapshot.tick.toLocaleString()} 尚未进入 ${winSummary.spec.label}`,
          }),
          h('p', {
            text: `该评估窗口从 Tick ${winSummary.spec.startTick.toLocaleString()} 起采样本；可切回「全周期」查看已沉积轨迹，或继续推进仿真至窗口区间。`,
          }),
          h('div', { class: 'actions-row', style: 'margin-top:10px' }, [
            h('button', {
              class: 'btn btn-primary btn-sm',
              type: 'button',
              text: '切回「全周期」',
              onClick: () => {
                app.overviewWindow = 'all';
                app.render(false);
              },
            }),
            snapshot.tick < snapshot.totalTicks
              ? h('button', {
                  class: 'btn btn-sm',
                  type: 'button',
                  text: '继续运行',
                  onClick: () => app.togglePlayPause(),
                })
              : null,
          ]),
        ]),
      ]),
    );
    return;
  }

  root.append(
    windowToolbar,
    fingerprintSection,

    // 2. 第二层主视觉：8 列阶级地层堆叠 + 存活总数双轨 | 4 列五维点+范围条（取代雷达图）
    h('div', { class: 'span-8' }, [
      chartFrame(
        '阶级结构堆叠',
        [classChart(plotRows, classCount), aliveTrackChart(plotRows), classLegend()],
        {
          lead: true,
          windowLabel: winSummary.spec.shortLabel,
          subtitle: `五地层存活人口占比 + 下轨存活总数 N=${snapshot.aliveCount}（死亡不折算为向上流动）`,
          definition:
            'P[c] = aliveInClass[c] / aliveTotal，分母仅含存活个体；颜色、岩性纹理与几何符号三通道编码。',
        },
      ),
    ]),
    h('div', { class: 'span-4' }, [
      chartFrame('五维窗口均值指纹', [fingerprintRangeStrip(winSummary)], {
        lead: true,
        windowLabel: winSummary.spec.shortLabel,
        subtitle: '圆点为窗口存活日均值，灰带为观测极差（未校准描述）',
        definition:
          '以水平点与极差条替代易误导面积的雷达多边形，在所选窗口内展示 Gini、Top10、Mup、Open O、Seg S 的均值与范围。',
      }),
    ]),

    // 3. 第三层小多图网格（共享同步悬停十字线）
    h('div', { class: 'span-6' }, [
      chartFrame(
        '财富与不平等',
        [
          h('div', { class: 'wealth-split' }, [
            h('div', { class: 'wealth-main-col' }, [
              wealthChart(plotRows, app.wealthLogScale, ghostRows),
              legend(
                app.wealthLogScale
                  ? [['log10(中位数财富+1)', 'var(--c4)']]
                  : [
                      ['Gini', 'var(--c4)'],
                      ['Top10% 份额', 'var(--c3)'],
                    ],
              ),
            ]),
            h('div', { class: 'wealth-lorenz-col' }, [
              renderLorenzChart(lorenzCurvePoints(app.controller.getState()), {
                width: 165,
                height: 155,
              }),
            ]),
          ]),
        ],
        {
          windowLabel: winSummary.spec.shortLabel,
          subtitle: `最新中位数财富 ${formatNumber(snapshot.latestStats?.medianValue)} · 含实时洛伦兹曲线`,
          definition:
            '基尼系数 G 与前 10% 财富占比基于存活个体当前 Value 计算；虚线为对照基准幽灵轨迹。',
          actions: [
            h('div', { class: 'segmented', role: 'group', ariaLabel: '财富图纵轴模式' }, [
              h('button', {
                type: 'button',
                ariaPressed: String(!app.wealthLogScale),
                text: 'Gini / Top10%',
                onClick: () => {
                  if (!app.wealthLogScale) return;
                  app.wealthLogScale = false;
                  app.render();
                },
              }),
              h('button', {
                type: 'button',
                ariaPressed: String(app.wealthLogScale),
                text: 'log10 中位数',
                onClick: () => {
                  if (app.wealthLogScale) return;
                  app.wealthLogScale = true;
                  app.render();
                },
              }),
            ]),
          ],
        },
      ),
    ]),
    h('div', { class: 'span-6' }, [
      chartFrame(
        '开放度与动态机会 E',
        [
          opennessChart(plotRows, classCount, ghostRows),
          legend([
            ['O (制度开放度)', 'var(--ink-1)'],
            ...Array.from(
              { length: classCount },
              (_, c) => [`E[C${c}]`, CLASS_COLORS[c] ?? 'var(--c0)'] as const,
            ),
          ]),
        ],
        {
          windowLabel: winSummary.spec.shortLabel,
          subtitle: '实线 O 为制度开放度慢变量；虚线为五阶层动态环境系数 E[c]',
          definition: 'O 随制度慢变量更新；E[c] 决定各阶层每日产出基准与跨越门槛参考。',
        },
      ),
    ]),
    h('div', { class: 'span-4' }, [
      chartFrame(
        '双向流动',
        [
          mobilityChart(plotRows, ghostRows),
          legend([
            ['Mup (上升参与率)', 'var(--c2)'],
            ['Mdown (下降参与率)', 'var(--now-ink)'],
          ]),
        ],
        {
          windowLabel: `${snapshot.config?.metrics.mobilityWindowDays ?? 365}d`,
          subtitle: '滑动窗口参与率（仅计存活者）',
          definition: 'Mup / Mdown 为滑动窗口内至少完成一次向上/向下跨层的存活者比例。',
        },
      ),
    ]),
    h('div', { class: 'span-4' }, [
      chartFrame(
        '网络结构',
        [
          networkChart(snapshot, plotRows, ghostRows),
          legend([
            ['跨层边占比', 'var(--c1)'],
            ['调整后隔离度 S', 'var(--c3)'],
          ]),
        ],
        {
          windowLabel: winSummary.spec.shortLabel,
          subtitle: `边数 ${snapshot.latestStats?.edgeCount ?? 0} · 均度 ${formatNumber(snapshot.latestStats?.avgDegree, 2)} · 连通分量 ${snapshot.latestStats?.connectedComponents ?? 0}`,
          definition:
            '调整后网络隔离度 S ∈ [-1, 1]；当存活连边为 0 时 S 显式置 0 并标注 edgeCount=0。',
        },
      ),
    ]),
    h('div', { class: 'span-4' }, [flowMatrixCard(snapshot)]),
    h('div', { class: 'span-4' }, [
      chartFrame(
        '竞争与净损耗',
        [
          competitionChart(plotRows),
          legend([
            ['败者损失 (loss)', 'var(--now-ink)'],
            ['胜者获得 (gain)', 'var(--c2)'],
          ]),
          competitionDirectionTable(snapshot),
        ],
        {
          subtitle: '单 tick 竞争损失/获得与原发起方向统计',
        },
      ),
    ]),
    h('div', { class: 'span-4' }, [
      chartFrame('寿命与按阶级死亡', [deathChart(snapshot, app)], {
        subtitle: '累计离世、按地层死亡与存活剩余寿命直方图',
      }),
    ]),
    h('div', { class: 'span-4' }, [phasePortraitCard(plotRows, ghostRows)]),
    h('div', { class: 'span-4' }, [
      chartFrame('行动分布与决策遥测', [decisionChart(snapshot)], {
        subtitle: '最近 500 条决策统计；离线策略不伪造模型 Token 成本',
      }),
    ]),
    h('div', { class: 'span-8' }, [
      chartFrame('实时审计事件流（最近有界 500 条）', [eventList(snapshot, app)], {
        subtitle: '点击带个体编号的事件可直达检查器；完整日志通过 Bundle 导出',
      }),
    ]),
  );
}

function unifiedEmptyStage(app: StratifyApp): HTMLElement {
  const ghost = svgEl('svg', {
    viewBox: '0 0 220 68',
    class: 'empty-strata-svg',
    'aria-hidden': 'true',
  });
  for (let c = 0; c < 5; c += 1) {
    const y = 2 + (4 - c) * 13;
    ghost.append(
      svgEl('rect', {
        x: 0,
        y,
        width: 220,
        height: 13,
        fill: `var(--c${c})`,
        'fill-opacity': 0.14,
      }),
      svgEl('rect', {
        x: 0,
        y,
        width: 220,
        height: 13,
        fill: stratumPatternUrl(c),
      }),
    );
  }
  ghost.append(
    svgEl('line', {
      x1: 2,
      x2: 2,
      y1: 0,
      y2: 68,
      stroke: 'var(--now)',
      'stroke-width': 2.5,
    }),
  );

  return h('section', { class: 'strata-empty-stage span-12' }, [
    ghost,
    h('div', { class: 'strata-empty-copy' }, [
      h('strong', { text: '尚未结算任何 tick' }),
      h('p', {}, [
        '按 ',
        h('kbd', { text: 'Space' }),
        ' 运行，或 ',
        h('kbd', { text: 'N' }),
        ' 单步推进；阶级地层、财富分布、流动与网络曲线将在同一时间轴上同步沉积。',
      ]),
      h('div', { class: 'actions-row', style: 'margin-top:10px' }, [
        h('button', {
          class: 'btn btn-primary btn-sm',
          type: 'button',
          text: '开始运行',
          onClick: () => app.start('testbench'),
        }),
        h('button', {
          class: 'btn btn-sm',
          type: 'button',
          text: '单步 +1',
          onClick: () => app.step(),
        }),
      ]),
    ]),
  ]);
}

function fingerprintStrip(snapshot: ControllerSnapshot): HTMLElement {
  const kpis = buildKpis(snapshot);
  const strip = h('div', { class: 'fingerprint-bar' });
  for (const kpi of kpis) {
    const isNa = kpi.value === '—';
    strip.append(
      h('div', { class: `fp-cell ${isNa ? 'is-na' : ''}`.trim(), title: kpi.definition }, [
        h('div', { class: 'fp-head' }, [
          h('span', { text: kpi.label }),
          h('code', { class: 'mono', text: kpi.symbol }),
        ]),
        h('div', { class: 'fp-val mono', text: kpi.value }),
        h('div', { class: 'fp-unit', text: kpi.unit }),
      ]),
    );
  }
  return strip;
}

function windowSummaryTable(win: WindowAggregate): HTMLElement {
  if (win.sampleCount === 0) {
    return h('p', {
      class: 'muted',
      style: 'margin-top:10px;font-size:12px',
      text: '当前运行尚未推进至所选评估窗口区间。',
    });
  }
  return h('div', { style: 'margin-top:12px' }, [
    table(
      ['窗口指标', '均值 / 统计值', '区间定义'],
      [
        [
          '观测范围',
          `Tick ${win.startObserved ?? 0} .. ${win.endObserved ?? 0} (${win.sampleCount} 行)`,
          win.spec.label,
        ],
        ['窗口均值 Gini', formatNumber(win.meanGini), '存活日算术平均'],
        ['窗口均值 Top10%', formatPercent(win.meanTop10), '存活日算术平均'],
        [
          '窗口均值 Mup / Mdown',
          `${formatNumber(win.meanMUp)} / ${formatNumber(win.meanMDown)}`,
          '双向滑动参与率均值',
        ],
        [
          '窗口均值 S / O',
          `${formatNumber(win.meanSegregation)} / ${formatNumber(win.meanOpenness)}`,
          '隔离度与开放度均值',
        ],
        [
          '阶级平均占比 P[0..4]',
          win.meanClassShares.map((v) => formatPercent(v, 1)).join(' · '),
          '各层存活占比均值',
        ],
      ],
    ),
  ]);
}

function minMaxOf(
  rows: readonly TickStats[],
  pick: (r: TickStats) => number,
): readonly [number | null, number | null] {
  let lo = Infinity;
  let hi = -Infinity;
  for (const r of rows) {
    if (r.aliveCount <= 0) continue;
    const v = pick(r);
    if (!Number.isFinite(v)) continue;
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  return Number.isFinite(lo) && Number.isFinite(hi) ? [lo, hi] : [null, null];
}

function fingerprintRangeStrip(win: WindowAggregate): HTMLElement {
  if (win.sampleCount === 0) {
    return h('div', {}, [emptyChart('该窗口尚无已结算样本', { width: 320, height: 220 })]);
  }
  const [gMin, gMax] = minMaxOf(win.rows, (r) => r.gini);
  const [tMin, tMax] = minMaxOf(win.rows, (r) => r.topWealthShare);
  const [mMin, mMax] = minMaxOf(win.rows, (r) => r.mUp);
  const [oMin, oMax] = minMaxOf(win.rows, (r) => r.openness);
  const [sMin, sMax] = minMaxOf(win.rows, (r) => r.segregation);

  const items: readonly RangeStripItem[] = [
    {
      label: '财富基尼',
      symbol: 'G',
      domainMin: 0,
      domainMax: 1,
      mean: win.meanGini,
      observedMin: gMin,
      observedMax: gMax,
      display: formatNumber(win.meanGini, 3),
    },
    {
      label: '前10%占比',
      symbol: 'Top10',
      domainMin: 0,
      domainMax: 1,
      mean: win.meanTop10,
      observedMin: tMin,
      observedMax: tMax,
      display: formatPercent(win.meanTop10, 1),
    },
    {
      label: '上升参与',
      symbol: 'Mup',
      domainMin: 0,
      domainMax: 1,
      mean: win.meanMUp,
      observedMin: mMin,
      observedMax: mMax,
      display: formatNumber(win.meanMUp, 3),
    },
    {
      label: '制度开放',
      symbol: 'O',
      domainMin: 0,
      domainMax: 1,
      mean: win.meanOpenness,
      observedMin: oMin,
      observedMax: oMax,
      display: formatNumber(win.meanOpenness, 3),
    },
    {
      label: '网络隔离',
      symbol: 'S',
      domainMin: -1,
      domainMax: 1,
      mean: win.meanSegregation,
      observedMin: sMin,
      observedMax: sMax,
      display: formatNumber(win.meanSegregation, 3),
    },
  ];
  return h('div', {}, [renderRangeStripChart(items, { width: 340, title: '五维窗口结构指纹' })]);
}

export interface ClassStackRow {
  readonly tick: number;
  readonly aliveCount: number;
  readonly classCounts: readonly number[];
}

/**
 * 阶级堆叠图的每一层上边界：同一 tick 内累加 class 0..i 的存活占比。
 */
export function buildClassStack(rows: readonly ClassStackRow[], classCount: number): Series[] {
  if (rows.length === 0) return [];
  const cumulative = new Array<number>(rows.length).fill(0);
  const series: Series[] = [];
  for (let classIndex = 0; classIndex < classCount; classIndex += 1) {
    for (let rowIndex = 0; rowIndex < rows.length; rowIndex += 1) {
      const row = rows[rowIndex];
      if (row === undefined) continue;
      const total = row.aliveCount > 0 ? row.aliveCount : 1;
      const share = (row.classCounts[classIndex] ?? 0) / total;
      cumulative[rowIndex] = (cumulative[rowIndex] ?? 0) + share;
    }
    series.push({
      label: `Class ${classIndex}`,
      color: CLASS_COLORS[classIndex] ?? 'var(--c0)',
      points: rows.map((row, rowIndex) => ({
        x: row.tick + 1,
        y: Math.min(1, Math.max(0, cumulative[rowIndex] ?? 0)),
      })),
    });
  }
  return series;
}

function classChart(rows: readonly TickStats[], classCount: number): SVGSVGElement {
  if (rows.length === 0) return emptyChart('尚无该窗口 tick 数据', { title: '阶级结构堆叠' });
  return renderStackedArea(buildClassStack(rows, classCount), {
    width: 620,
    height: 215,
    yMin: 0,
    yMax: 1,
    xLabel: 'tick',
    yLabel: '存活人口占比',
    title: '阶级结构堆叠',
  });
}

function aliveTrackChart(rows: readonly TickStats[]): SVGSVGElement | null {
  if (rows.length === 0) return null;
  let maxAlive = 1;
  for (const r of rows) {
    if (r.aliveCount > maxAlive) maxAlive = r.aliveCount;
  }
  return renderLineChart(
    [
      {
        label: '存活 N',
        color: 'var(--ink-1)',
        points: rows.map((row) => ({ x: row.tick + 1, y: row.aliveCount })),
      },
    ],
    {
      width: 620,
      height: 76,
      yMin: 0,
      yMax: maxAlive,
      yLabel: '存活总数 N',
      title: '存活总人口趋势',
    },
  );
}

function sliceZoomRange(
  rows: readonly TickStats[],
  startPct: number,
  endPct: number,
): readonly TickStats[] {
  if (rows.length <= 2 || (startPct <= 0 && endPct >= 100)) return rows;
  const lo = Math.max(0, Math.min(rows.length - 1, Math.floor((rows.length * startPct) / 100)));
  const hi = Math.max(lo + 1, Math.min(rows.length, Math.ceil((rows.length * endPct) / 100)));
  return rows.slice(lo, hi);
}

function downloadStatsCsv(
  runId: string | null,
  windowKey: string,
  rows: readonly TickStats[],
): void {
  if (rows.length === 0) return;
  const csv = statsToCsv(rows);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const anchor = h('a', {
    href: URL.createObjectURL(blob),
    download: `${runId ?? 'stratify'}-${windowKey}-stats.csv`,
  });
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(anchor.href), 1000);
}

function wealthChart(
  rows: readonly TickStats[],
  logMedianMode = false,
  ghostRows: readonly TickStats[] = [],
): SVGSVGElement {
  if (rows.length === 0) return emptyChart('尚无该窗口 tick 数据');
  if (logMedianMode) {
    const logSeries: Series = {
      label: 'log10(median+1)',
      color: 'var(--c4)',
      points: rows.map((row) => ({
        x: row.tick + 1,
        y: Math.log10(Math.max(0, row.medianValue) + 1),
      })),
    };
    const ghostLog: Series[] =
      ghostRows.length === 0
        ? []
        : [
            {
              label: '对照 log10',
              color: 'var(--c4)',
              points: ghostRows.map((row) => ({
                x: row.tick + 1,
                y: Math.log10(Math.max(0, row.medianValue) + 1),
              })),
            },
          ];
    return renderLineChart([logSeries], {
      height: 195,
      yMin: 0,
      xLabel: 'tick',
      yLabel: 'log10(V+1)',
      title: '中位数财富对数轨迹',
      ghostSeries: ghostLog,
    });
  }
  const gini: Series = {
    label: 'Gini',
    color: 'var(--c4)',
    points: rows.map((row) => ({ x: row.tick + 1, y: row.gini })),
  };
  const top10: Series = {
    label: 'Top10%',
    color: 'var(--c3)',
    points: rows.map((row) => ({ x: row.tick + 1, y: row.topWealthShare })),
    dashed: true,
  };
  const ghostSeries: Series[] =
    ghostRows.length === 0
      ? []
      : [
          {
            label: '对照 Gini',
            color: 'var(--c4)',
            points: ghostRows.map((row) => ({ x: row.tick + 1, y: row.gini })),
          },
        ];
  return renderLineChart([gini, top10], {
    height: 195,
    yMin: 0,
    yMax: 1,
    xLabel: 'tick',
    yLabel: '[0,1]',
    title: '财富基尼与前 10% 占比',
    ghostSeries,
  });
}

function mobilityChart(
  rows: readonly TickStats[],
  ghostRows: readonly TickStats[] = [],
): SVGSVGElement {
  if (rows.length === 0) return emptyChart('尚无该窗口 tick 数据');
  const ghostSeries: Series[] =
    ghostRows.length === 0
      ? []
      : [
          {
            label: '对照 Mup',
            color: 'var(--c2)',
            points: ghostRows.map((row) => ({ x: row.tick + 1, y: row.mUp })),
          },
          {
            label: '对照 Mdown',
            color: 'var(--now-ink)',
            points: ghostRows.map((row) => ({ x: row.tick + 1, y: row.mDown })),
          },
        ];
  return renderLineChart(
    [
      {
        label: 'Mup',
        color: 'var(--c2)',
        points: rows.map((row) => ({ x: row.tick + 1, y: row.mUp })),
      },
      {
        label: 'Mdown',
        color: 'var(--now-ink)',
        points: rows.map((row) => ({ x: row.tick + 1, y: row.mDown })),
        dashed: true,
      },
    ],
    {
      height: 185,
      yMin: 0,
      yMax: 1,
      xLabel: 'tick',
      yLabel: '窗口参与率',
      title: '双向流动',
      ghostSeries,
    },
  );
}

function networkChart(
  snapshot: ControllerSnapshot,
  rows: readonly TickStats[],
  ghostRows: readonly TickStats[] = [],
): SVGSVGElement {
  const latest = snapshot.latestStats;
  if (latest === null || rows.length === 0)
    return emptyChart('尚无该窗口 tick 数据', { height: 185 });
  if (latest.edgeCount === 0) {
    return emptyChart('edgeCount = 0（无存活连边；S 置 0，不代表完全隔离）', { height: 185 });
  }
  const ghostSeries: Series[] =
    ghostRows.length === 0
      ? []
      : [
          {
            label: '对照 S',
            color: 'var(--c3)',
            points: ghostRows.map((row) => ({ x: row.tick + 1, y: row.segregation })),
          },
        ];
  return renderLineChart(
    [
      {
        label: 'crossShare',
        color: 'var(--c1)',
        points: rows.map((row) => ({ x: row.tick + 1, y: row.crossClassEdgeShare })),
      },
      {
        label: 'S',
        color: 'var(--c3)',
        points: rows.map((row) => ({ x: row.tick + 1, y: row.segregation })),
        dashed: true,
      },
    ],
    {
      height: 185,
      yMin: -1,
      yMax: 1,
      xLabel: 'tick',
      yLabel: '比例 / S',
      title: '网络结构',
      ghostSeries,
    },
  );
}

function opennessChart(
  rows: readonly TickStats[],
  classCount: number,
  ghostRows: readonly TickStats[] = [],
): SVGSVGElement {
  if (rows.length === 0) return emptyChart('尚无该窗口 tick 数据', { height: 195 });
  const series: Series[] = [
    {
      label: 'O',
      color: 'var(--ink-1)',
      points: rows.map((row) => ({ x: row.tick + 1, y: row.openness })),
    },
  ];
  let maxE = 1;
  for (let classIndex = 0; classIndex < classCount; classIndex += 1) {
    const pts = rows.map((row) => {
      const val = row.eByClass[classIndex] ?? 0;
      if (val > maxE) maxE = val;
      return { x: row.tick + 1, y: val };
    });
    series.push({
      label: `E[${classIndex}]`,
      color: CLASS_COLORS[classIndex] ?? 'var(--c0)',
      points: pts,
      dashed: true,
    });
  }
  const ghostSeries: Series[] =
    ghostRows.length === 0
      ? []
      : [
          {
            label: '对照 O',
            color: 'var(--ink-1)',
            points: ghostRows.map((row) => ({ x: row.tick + 1, y: row.openness })),
          },
        ];
  return renderLineChart(series, {
    height: 195,
    yMin: 0,
    yMax: Math.max(1, maxE),
    xLabel: 'tick',
    yLabel: 'O / E',
    title: '开放度与动态机会',
    ghostSeries,
    directLabels: false,
  });
}

function legend(items: readonly (readonly [string, string])[]): HTMLElement {
  return h(
    'div',
    { class: 'legend' },
    items.map(([label, color]) =>
      h('span', { class: 'legend-item' }, [
        h('span', { class: 'legend-swatch', style: `background:${color}` }),
        h('span', { text: label }),
      ]),
    ),
  );
}

function classLegend(): HTMLElement {
  return h(
    'div',
    { class: 'legend' },
    [0, 1, 2, 3, 4].map((c) => {
      const sw = svgEl('svg', {
        viewBox: '0 0 14 10',
        width: 14,
        height: 10,
        class: 'legend-lith-swatch',
        'aria-hidden': 'true',
      });
      sw.append(
        svgEl('rect', { width: 14, height: 10, fill: `var(--c${c})`, 'fill-opacity': 0.78 }),
        svgEl('rect', { width: 14, height: 10, fill: stratumPatternUrl(c) }),
      );
      return h('span', { class: 'legend-item' }, [
        classGlyph(c, 11),
        sw,
        h('span', { text: classStratumLabel(c) }),
      ]);
    }),
  );
}

function competitionChart(rows: readonly TickStats[]): SVGSVGElement {
  if (rows.length === 0) return emptyChart('尚无该窗口 tick 数据', { height: 170 });
  const loss: Series = {
    label: 'loss',
    color: 'var(--now-ink)',
    points: rows.map((row) => ({ x: row.tick + 1, y: row.competitionLoss })),
  };
  const gain: Series = {
    label: 'gain',
    color: 'var(--c2)',
    points: rows.map((row) => ({ x: row.tick + 1, y: row.competitionGain })),
    dashed: true,
  };
  return renderLineChart([loss, gain], {
    height: 170,
    yMin: 0,
    xLabel: 'tick',
    yLabel: 'Value',
    title: '竞争损失与获得',
  });
}

function competitionDirectionTable(snapshot: ControllerSnapshot): HTMLElement {
  const dirRows = competitionByDirection(snapshot.events);
  return h('div', { style: 'margin-top:8px' }, [
    table(
      ['发起方向', '场次', '发起胜率', '净损耗'],
      dirRows.map((r) => [
        r.label,
        String(r.count),
        r.winRate === null ? '—' : formatPercent(r.winRate, 0),
        formatNumber(r.netFriction, 1),
      ]),
    ),
  ]);
}

function deathChart(snapshot: ControllerSnapshot, app: StratifyApp): HTMLElement {
  if (snapshot.stats.length === 0) return h('div', {}, [emptyChart('尚无 tick 数据')]);
  const sampled = sampleRows(snapshot.stats, PRE_SAMPLE_LIMIT);
  const cumAtTick = new Map<number, number>();
  let cumulative = 0;
  for (const row of snapshot.stats) {
    cumulative += row.deathCount;
    cumAtTick.set(row.tick, cumulative);
  }
  const points = sampled.map((row) => ({
    x: row.tick + 1,
    y: cumAtTick.get(row.tick) ?? 0,
  }));

  const state = app.controller.getState();
  const classCount = snapshot.config?.population.classCount ?? 5;
  const deathsByClass = new Array<number>(classCount).fill(0);
  if (state !== null) {
    for (const agent of state.society.agents) {
      if (!agent.alive) {
        deathsByClass[agent.classIndex] = (deathsByClass[agent.classIndex] ?? 0) + 1;
      }
    }
  }
  const lifeBins = remainingLifeBins(state).map((bin, idx) => ({
    ...bin,
    color: CLASS_COLORS[idx % CLASS_COLORS.length] ?? 'var(--c0)',
  }));
  return h('div', {}, [
    renderLineChart([{ label: 'deaths', color: 'var(--c0)', points }], {
      height: 105,
      yMin: 0,
      xLabel: 'tick',
      yLabel: '人',
      title: '累计死亡',
    }),
    renderBarChart(
      deathsByClass.map((value, index) => ({
        label: `C${index}`,
        value,
        color: CLASS_COLORS[index] ?? 'var(--c0)',
      })),
      { height: 92, title: '按阶级死亡' },
    ),
    renderBarChart(lifeBins, { height: 92, title: '存活个体剩余寿命直方图' }),
  ]);
}

function phasePortraitCard(
  rows: readonly TickStats[],
  ghostRows: readonly TickStats[],
): HTMLElement {
  let yAxis: PhaseYAxis = 'segregation';
  const body = h('div', {});
  const toggleBtn = h('button', {
    class: 'btn btn-sm btn-ghost',
    type: 'button',
    title: '点击切换纵轴：隔离度 S / 基尼系数 G',
    text: '纵轴: S',
    onClick: () => {
      yAxis = yAxis === 'segregation' ? 'gini' : 'segregation';
      toggleBtn.textContent = yAxis === 'segregation' ? '纵轴: S' : '纵轴: G';
      renderBody();
    },
  });
  const renderBody = (): void => {
    body.replaceChildren(renderPhasePortrait(rows, { yAxis, ghostRows }));
  };
  renderBody();
  return chartFrame('体制相空间轨迹 (O × S/G)', [body], {
    subtitle: '开放度 O 与隔离度 S（或基尼 G）轨迹；虚圈为 D1 参考质心',
    definition:
      '横轴为制度开放度 O，纵轴为隔离度 S 或基尼 G；空心圆为起点，勘探橙实心圆为当前状态。',
    actions: [toggleBtn],
  });
}

function flowMatrixCard(snapshot: ControllerSnapshot): HTMLElement {
  const windowLabel = `${snapshot.config?.metrics.flowWindowDays ?? 365}d`;
  const latest = snapshot.latestStats;
  if (latest === null || latest.flowMatrix.length === 0) {
    return chartFrame('窗口阶级转移矩阵', [emptyChart('窗口内尚无阶级转移', { height: 220 })], {
      windowLabel,
      subtitle: '行 = 来源层，列 = 目标层',
    });
  }
  const labels = latest.flowMatrix.map((_, index) => `C${index}`);
  let showMatrix = false;
  const toggleBtn = h('button', {
    class: 'btn btn-sm btn-ghost',
    type: 'button',
    title: '在流带图与 5×5 频次矩阵间切换',
    text: '5×5 矩阵',
    onClick: () => {
      showMatrix = !showMatrix;
      toggleBtn.textContent = showMatrix ? '流带图' : '5×5 矩阵';
      renderBody();
    },
  });
  const body = h('div', {});
  const renderBody = (): void => {
    body.replaceChildren(
      showMatrix
        ? renderHeatmap(latest.flowMatrix, labels, labels, { height: 215, title: '阶级转移矩阵' })
        : renderFlowRibbon(latest.flowMatrix, labels, { height: 215, title: '阶层流动流带图' }),
    );
  };
  renderBody();
  return chartFrame('窗口阶级转移矩阵', [body], {
    windowLabel,
    subtitle: '行 = 来源层，列 = 目标层',
    actions: [toggleBtn],
  });
}

function decisionChart(snapshot: ControllerSnapshot): HTMLElement {
  if (snapshot.decisions.length === 0) return h('div', {}, [emptyChart('尚无决策记录')]);
  const counts: Record<string, number> = {
    accumulate: 0,
    ascend: 0,
    descend: 0,
    compete: 0,
  };
  let fallbackCount = 0;
  const recentSlice = snapshot.decisions.slice(-500);
  for (const record of recentSlice) {
    if (record.source === 'fallback') fallbackCount += 1;
    if (record.selectedAction === 'accumulate')
      counts['accumulate'] = (counts['accumulate'] ?? 0) + 1;
    else if (record.selectedAction === 'ascend') counts['ascend'] = (counts['ascend'] ?? 0) + 1;
    else if (record.selectedAction === 'descend') counts['descend'] = (counts['descend'] ?? 0) + 1;
    else counts['compete'] = (counts['compete'] ?? 0) + 1;
  }
  const total = recentSlice.length || 1;
  return h('div', {}, [
    renderBarChart(
      [
        { label: 'accumulate', value: counts['accumulate'] ?? 0, color: 'var(--c0)' },
        { label: 'ascend', value: counts['ascend'] ?? 0, color: 'var(--c2)' },
        { label: 'descend', value: counts['descend'] ?? 0, color: 'var(--now-ink)' },
        { label: 'compete', value: counts['compete'] ?? 0, color: 'var(--c3)' },
      ],
      { height: 150, yLabel: '决策数', title: '行动分布' },
    ),
    h('div', { class: 'actions-row', style: 'margin:6px 0' }, [
      badge(`样本 ${recentSlice.length} 条`, 'muted'),
      badge(
        `回退率 ${formatPercent(fallbackCount / total, 1)}`,
        fallbackCount / total > 0.2 ? 'danger' : 'ok',
      ),
    ]),
    table(
      ['行动类型', '频次', '占比'],
      Object.entries(counts).map(([action, count]) => [
        action,
        String(count),
        formatPercent(count / total),
      ]),
    ),
  ]);
}

function eventList(snapshot: ControllerSnapshot, app: StratifyApp): HTMLElement {
  const filterButtons = h(
    'div',
    { class: 'segmented', role: 'group', ariaLabel: '事件筛选', style: 'margin-bottom:8px' },
    (['all', 'mobility', 'compete', 'death'] as const).map((kind) => {
      const iconNode =
        kind === 'mobility'
          ? directionGlyph('both', 10)
          : kind === 'compete'
            ? icon('crosshair', 11)
            : kind === 'death'
              ? icon('x', 11)
              : null;
      const label =
        kind === 'all'
          ? '全部事件'
          : kind === 'mobility'
            ? '升降阶'
            : kind === 'compete'
              ? '竞争博弈'
              : '死亡与失效';
      return h(
        'button',
        {
          type: 'button',
          ariaPressed: String(app.eventFilter === kind),
          onClick: () => {
            app.eventFilter = kind;
            app.render();
          },
        },
        [iconNode, h('span', { text: label })],
      );
    }),
  );

  const filteredEvents =
    app.eventFilter === 'all'
      ? snapshot.events
      : snapshot.events.filter((ev) => {
          if (app.eventFilter === 'mobility') {
            return ev.type === 'class_ascended' || ev.type === 'class_descended';
          }
          if (app.eventFilter === 'compete') {
            return ev.type === 'competition_resolved';
          }
          return ev.type === 'agent_died' || ev.type === 'action_invalid';
        });

  const events = eventViews(filteredEvents, 100);
  if (events.length === 0) {
    return h('div', {}, [
      filterButtons,
      h('p', { class: 'muted', style: 'font-size:12px', text: '当前筛选条件下尚无事件。' }),
    ]);
  }
  const list = h('ul', { class: 'event-list' });
  for (const event of events) {
    const matchAgent = /a-\d{4}/.exec(event.summary)?.[0] ?? null;
    list.append(
      h(
        'li',
        {
          class: matchAgent !== null ? 'is-clickable' : '',
          title: matchAgent !== null ? `点击在检查器查看 ${matchAgent}` : '',
          onClick: () => {
            if (matchAgent !== null) {
              app.selectedAgentId = matchAgent;
              app.setTab('inspector');
            }
          },
        },
        [
          h('span', { class: 'muted', text: `t${event.tick}.${event.seq}` }),
          h('span', { class: 'event-type-pill', text: event.type }),
          h('span', { text: event.summary }),
        ],
      ),
    );
  }
  return h('div', {}, [filterButtons, list]);
}

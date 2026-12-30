import {
  formatNumber,
  type AgentMechanismAnatomy,
  type LifeTimelinePoint,
} from '../../app/view-model.js';
import { h } from '../dom.js';
import { stratumPatternUrl } from '../strata/lithology.js';
import { svgEl } from './core.js';

export function renderAccumulationAnatomy(anatomy: AgentMechanismAnatomy): HTMLElement {
  const pills: readonly { label: string; value: string; tip: string }[] = [
    {
      label: `E[C${anatomy.classIndex}]`,
      value: formatNumber(anatomy.eClass, 2),
      tip: '所在阶层当期动态环境系数 E[c]',
    },
    {
      label: 'ge',
      value: formatNumber(anatomy.ge, 2),
      tip: '个体先天禀赋系数',
    },
    {
      label: 'F(hard)',
      value: formatNumber(anatomy.effortFactor, 2),
      tip: '努力度饱和映射函数产出乘子',
    },
    {
      label: 'Opp',
      value: formatNumber(anatomy.opportunity, 2),
      tip: '邻里中位数财富相对于全社会中位数的网络机会乘子',
    },
  ];

  return h('div', { class: 'anatomy-block' }, [
    h('div', { class: 'anatomy-head' }, [
      h('span', { class: 'muted', text: '单日积累配方' }),
      h('strong', {
        class: 'mono',
        text: `+${formatNumber(anatomy.expectedDailyGain, 2)} V/日`,
      }),
    ]),
    h(
      'div',
      { class: 'anatomy-pills' },
      pills.map((p) =>
        h('span', { class: 'anatomy-pill', title: p.tip }, [
          h('span', { class: 'muted', text: `${p.label} ` }),
          h('strong', { class: 'mono', text: p.value }),
        ]),
      ),
    ),
  ]);
}

export function renderAscentWaterfall(anatomy: AgentMechanismAnatomy): HTMLElement {
  if (!anatomy.canAscendFurther) {
    return h('div', { class: 'anatomy-block' }, [
      h('span', { class: 'muted', text: '已处最高地层（C4 金矿脉），无更高升阶门槛。' }),
    ]);
  }
  const total = Math.max(1e-6, anatomy.ascendTotalRequired);
  const costPct = (anatomy.ascendCost / total) * 100;
  const cushionPct = (anatomy.ascendCushion / total) * 100;
  const barrierPct = (anatomy.ascendBarrier / total) * 100;
  const wealthPct = Math.min(100, (anatomy.value / total) * 100);

  return h('div', { class: 'anatomy-block' }, [
    h('div', { class: 'anatomy-head' }, [
      h('span', { class: 'muted', text: `升入 C${anatomy.classIndex + 1} 三段门槛` }),
      h('span', {
        class: 'mono',
        text:
          anatomy.ascendGap <= 0
            ? '已达标'
            : `尚缺 ${formatNumber(anatomy.ascendGap, 1)} / 需 ${formatNumber(total, 1)}`,
      }),
    ]),
    h(
      'div',
      {
        class: 'waterfall-track',
        title: '灰岩蓝=跨越费 | 粉砂绿=持有裕度 | 金矿赭=稀缺壁垒 | 勘探橙竖线=当前财富',
      },
      [
        h('div', { class: 'waterfall-seg seg-cost', style: `width:${costPct.toFixed(1)}%` }),
        h('div', { class: 'waterfall-seg seg-cushion', style: `width:${cushionPct.toFixed(1)}%` }),
        h('div', { class: 'waterfall-seg seg-barrier', style: `width:${barrierPct.toFixed(1)}%` }),
        h('div', {
          class: 'waterfall-marker',
          style: `left:${wealthPct.toFixed(1)}%`,
          title: `当前财富 ${formatNumber(anatomy.value, 1)}`,
        }),
      ],
    ),
    h('div', { class: 'anatomy-sub mono muted' }, [
      h('span', { text: `费 ${formatNumber(anatomy.ascendCost, 0)}` }),
      h('span', { text: `裕度 ${formatNumber(anatomy.ascendCushion, 0)}` }),
      h('span', { text: `壁垒 ${formatNumber(anatomy.ascendBarrier, 0)}` }),
    ]),
  ]);
}

/**
 * 个体「岩芯条」（Drill Core Strip）：
 * 将个体一生经历的阶级转化为带矿物色 + 岩性纹理的水平钻孔岩芯段，
 * 并在阶层跃迁时刻刻画垂直层理线与事件标记。
 */
export function renderDrillCoreStrip(
  points: readonly LifeTimelinePoint[],
  maxTick: number,
  currentClassIndex: number,
  options: { readonly width?: number; readonly height?: number; readonly compact?: boolean } = {},
): HTMLElement {
  const width = options.width ?? 296;
  const height = options.height ?? 44;
  const spanX = Math.max(1, maxTick);
  const svg = svgEl('svg', {
    viewBox: `0 0 ${width} ${height}`,
    preserveAspectRatio: 'none',
    class: 'drill-core-svg',
    role: 'img',
    'aria-label': '个体阶层岩芯条',
  });

  // 合并同阶级连续区间为水平岩芯段
  const segments: { startTick: number; endTick: number; classIndex: number }[] = [];
  if (points.length === 0) {
    segments.push({ startTick: 0, endTick: spanX, classIndex: currentClassIndex });
  } else {
    let segStart = 0;
    let segClass = points[0]!.classIndex;
    for (let i = 1; i < points.length; i += 1) {
      const p = points[i]!;
      if (p.classIndex !== segClass) {
        segments.push({ startTick: segStart, endTick: p.tick, classIndex: segClass });
        segStart = p.tick;
        segClass = p.classIndex;
      }
    }
    segments.push({ startTick: segStart, endTick: spanX, classIndex: segClass });
  }

  const xOf = (t: number): number => Math.min(width, Math.max(0, (t / spanX) * width));

  for (let i = 0; i < segments.length; i += 1) {
    const seg = segments[i]!;
    const x0 = xOf(seg.startTick);
    const x1 = xOf(seg.endTick);
    const w = Math.max(2, x1 - x0);
    const c = Math.max(0, Math.min(4, seg.classIndex));
    svg.append(
      svgEl('rect', {
        x: x0.toFixed(1),
        y: 0,
        width: w.toFixed(1),
        height,
        fill: `var(--c${c})`,
        'fill-opacity': 0.42,
      }),
      svgEl('rect', {
        x: x0.toFixed(1),
        y: 0,
        width: w.toFixed(1),
        height,
        fill: stratumPatternUrl(c),
      }),
    );
    if (i > 0) {
      svg.append(
        svgEl('line', {
          x1: x0.toFixed(1),
          x2: x0.toFixed(1),
          y1: 0,
          y2: height,
          stroke: 'var(--ink-1)',
          'stroke-width': 1.4,
        }),
      );
    }
  }

  // 事件刻点（底部 6px 刻度）
  for (const p of points) {
    if (p.kind === 'born') continue;
    const x = xOf(p.tick);
    const color =
      p.kind === 'ascend'
        ? 'var(--ink-1)'
        : p.kind === 'descend'
          ? 'var(--now-ink)'
          : p.kind === 'died'
            ? 'var(--danger)'
            : 'var(--c3)';
    const marker = svgEl('rect', {
      x: (x - 1.2).toFixed(1),
      y: p.kind === 'ascend' ? 2 : height - 8,
      width: 2.4,
      height: 6,
      fill: color,
    });
    marker.append(svgEl('title', {}, `t${p.tick} · ${p.label}`));
    svg.append(marker);
  }

  // 最近一次跃迁注记
  const lastMove = [...points]
    .reverse()
    .find((p) => p.kind === 'ascend' || p.kind === 'descend' || p.kind === 'died');
  const midLabel =
    lastMove === undefined
      ? `C${currentClassIndex}`
      : lastMove.kind === 'ascend'
        ? `跨越 C${lastMove.classIndex} · t ${lastMove.tick}`
        : lastMove.kind === 'descend'
          ? `跌落 C${lastMove.classIndex} · t ${lastMove.tick}`
          : `离世 · t ${lastMove.tick}`;

  return h('div', { class: `corestrip ${options.compact ? 'corestrip-compact' : ''}`.trim() }, [
    svg,
    h('div', { class: 'corestrip-axis mono' }, [
      h('span', { text: 't 0' }),
      h('span', { text: midLabel }),
      h('span', { text: `t ${maxTick.toLocaleString()}` }),
    ]),
  ]);
}

export function renderLifeTrajectoryStrip(
  points: readonly LifeTimelinePoint[],
  maxTick: number,
  classCount = 5,
): SVGSVGElement {
  const width = 460;
  const height = 86;
  const left = 28;
  const right = width - 12;
  const top = 10;
  const bottom = height - 18;
  const spanX = Math.max(1, maxTick);
  const svg = svgEl('svg', {
    viewBox: `0 0 ${width} ${height}`,
    class: 'chart',
    role: 'img',
    'aria-label': '个体人生阶梯轨迹带',
  });

  const bandStep = (bottom - top) / Math.max(1, classCount - 1);
  for (let c = 0; c < classCount; c += 1) {
    const y = bottom - c * bandStep;
    svg.append(
      svgEl('line', {
        x1: left,
        y1: y,
        x2: right,
        y2: y,
        stroke: 'var(--rule)',
        'stroke-width': 1,
      }),
      svgEl('text', { x: left - 5, y: y + 3, 'text-anchor': 'end', class: 'chart-axis' }, `C${c}`),
    );
  }

  if (points.length === 0) return svg;

  const xOfTick = (t: number): number =>
    left + Math.min(1, Math.max(0, t / spanX)) * (right - left);
  const yOfClass = (c: number): number => bottom - c * bandStep;

  const pathParts: string[] = [];
  for (let i = 0; i < points.length; i += 1) {
    const p = points[i]!;
    const x = xOfTick(p.tick);
    const y = yOfClass(p.classIndex);
    if (i === 0) {
      pathParts.push(`M${x.toFixed(1)},${y.toFixed(1)}`);
    } else {
      const prevY = yOfClass(points[i - 1]!.classIndex);
      pathParts.push(`L${x.toFixed(1)},${prevY.toFixed(1)} L${x.toFixed(1)},${y.toFixed(1)}`);
    }
  }
  const last = points[points.length - 1]!;
  pathParts.push(`L${xOfTick(maxTick).toFixed(1)},${yOfClass(last.classIndex).toFixed(1)}`);

  svg.append(
    svgEl('path', {
      d: pathParts.join(' '),
      fill: 'none',
      stroke: 'var(--ink-1)',
      'stroke-width': 1.8,
    }),
  );

  for (const p of points) {
    if (p.kind === 'born') continue;
    const x = xOfTick(p.tick);
    const y = yOfClass(p.classIndex);
    const color =
      p.kind === 'ascend'
        ? `var(--c${Math.min(4, p.classIndex)})`
        : p.kind === 'descend'
          ? 'var(--now-ink)'
          : p.kind === 'compete_win'
            ? 'var(--ok)'
            : p.kind === 'died'
              ? 'var(--danger)'
              : 'var(--c3)';
    const dot = svgEl('circle', {
      cx: x,
      cy: y,
      r: 3.3,
      fill: color,
      stroke: 'var(--surface)',
      'stroke-width': 1,
    });
    dot.append(svgEl('title', {}, `t${p.tick} · ${p.label}`));
    svg.append(dot);
  }

  svg.append(
    svgEl('text', { x: left, y: height - 3, class: 'chart-axis' }, 't0'),
    svgEl(
      'text',
      { x: right, y: height - 3, 'text-anchor': 'end', class: 'chart-axis' },
      `t${maxTick}`,
    ),
  );
  return svg;
}

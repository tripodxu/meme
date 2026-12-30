import type { ControllerSnapshot } from '../../app/types.js';
import { OVERVIEW_WINDOWS, type WindowKey } from '../../app/view-model.js';
import { hoveredTick } from '../charts/crosshair.js';
import { BURN_IN_PATTERN_ID } from '../strata/lithology.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

function svgEl<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | number>,
  text?: string,
): SVGElementTagNameMap[K] {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [key, value] of Object.entries(attrs)) {
    el.setAttribute(key, String(value));
  }
  if (text !== undefined) el.textContent = text;
  return el;
}

export interface DepositionRulerCallbacks {
  readonly onSelectWindow: (win: WindowKey) => void;
  readonly onJumpSnapshot: (tick: number) => void;
}

/**
 * 沉积时间尺（Deposition Ruler）：
 * 常驻底部，将整场运行的五阶级存活占比绘制为一根横置岩芯条，同时集成预热斜纹、
 * w1/w2/w3 窗口括号、年份/tick 标尺、快照刻度、勘探橙播放头，以及与宏观图表双向联动的
 * 悬停勘探游标与实时地层占比读数。
 * 纯视图读取 `snapshot.stats` 现有聚合，绝不在前端复制结算公式。
 */
export class DepositionRuler {
  readonly root: HTMLElement;
  private readonly svg: SVGSVGElement;
  private readonly hoverTip: HTMLElement;
  private hoverLine: SVGLineElement | null = null;
  private width = 720;
  private lastSig = '';
  private lastSnapshot: ControllerSnapshot | null = null;
  private lastWindow: WindowKey = 'all';
  private resizeObserver: ResizeObserver | null = null;
  private unsubCrosshair: (() => void) | null = null;

  constructor(private readonly callbacks: DepositionRulerCallbacks) {
    this.root = document.createElement('div');
    this.root.className = 'deposition-ruler-track';

    this.svg = svgEl('svg', {
      class: 'deposition-svg',
      viewBox: `0 0 ${this.width} 50`,
      role: 'img',
      'aria-label': '实验沉积时间尺',
    });

    this.hoverTip = document.createElement('div');
    this.hoverTip.className = 'ruler-hover-tip mono';
    this.hoverTip.hidden = true;

    this.root.append(this.svg, this.hoverTip);
    this.bindResize();
    this.bindHoverSync();
  }

  private bindResize(): void {
    if (typeof ResizeObserver === 'undefined') return;
    this.resizeObserver = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (entry === undefined) return;
      const nextW = Math.max(220, Math.round(entry.contentRect.width));
      if (Math.abs(nextW - this.width) > 4) {
        this.width = nextW;
        this.lastSig = '';
        if (this.lastSnapshot !== null) {
          this.update(this.lastSnapshot, this.lastWindow);
        }
      }
    });
    this.resizeObserver.observe(this.root);
  }

  private bindHoverSync(): void {
    this.svg.addEventListener('mousemove', (event: MouseEvent) => {
      const snap = this.lastSnapshot;
      if (snap === null || snap.stats.length === 0) return;
      const rect = this.svg.getBoundingClientRect();
      if (rect.width <= 0) return;
      const ratio = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
      const total = Math.max(1, snap.totalTicks);
      const targetTick = Math.round(ratio * total);
      const maxSettledTick = snap.stats[snap.stats.length - 1]?.tick ?? 0;
      if (targetTick > maxSettledTick + Math.max(2, snap.config?.schedule.statsStride ?? 1)) {
        hoveredTick.set(null);
        this.renderHoverReadout(null);
        return;
      }
      hoveredTick.set(targetTick);
    });

    this.svg.addEventListener('mouseleave', () => {
      hoveredTick.set(null);
      this.renderHoverReadout(null);
    });

    this.unsubCrosshair = hoveredTick.subscribe((tick) => {
      this.renderHoverReadout(tick);
    });
  }

  private renderHoverReadout(tick: number | null): void {
    const snap = this.lastSnapshot;
    if (tick === null || snap === null || snap.stats.length === 0) {
      if (this.hoverLine !== null) this.hoverLine.style.display = 'none';
      this.hoverTip.hidden = true;
      return;
    }
    const stats = snap.stats;
    // 二分查找最接近 tick 的观测行
    let lo = 0;
    let hi = stats.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if ((stats[mid]?.tick ?? 0) < tick) lo = mid + 1;
      else hi = mid;
    }
    const chosenIdx =
      lo > 0 &&
      Math.abs((stats[lo - 1]?.tick ?? 0) - tick) < Math.abs((stats[lo]?.tick ?? 0) - tick)
        ? lo - 1
        : lo;
    const row = stats[chosenIdx];
    if (row === undefined) {
      if (this.hoverLine !== null) this.hoverLine.style.display = 'none';
      this.hoverTip.hidden = true;
      return;
    }

    const total = Math.max(1, snap.totalTicks);
    const padX = 1;
    const innerW = Math.max(10, this.width - padX * 2);
    const x = padX + (Math.min(total, Math.max(0, row.tick + 1)) / total) * innerW;

    if (this.hoverLine !== null) {
      this.hoverLine.setAttribute('x1', x.toFixed(1));
      this.hoverLine.setAttribute('x2', x.toFixed(1));
      this.hoverLine.style.display = '';
    }

    const alive = Math.max(1, row.aliveCount);
    const shares = row.classCounts
      .slice(0, 5)
      .map((cnt, idx) => `C${idx} ${Math.round((cnt / alive) * 100)}%`)
      .join(' · ');
    this.hoverTip.textContent = `t ${row.tick} · ${shares} · G ${row.gini.toFixed(3)} · O ${row.openness.toFixed(3)}`;
    const pct = Math.min(84, Math.max(16, (x / Math.max(1, this.width)) * 100));
    this.hoverTip.style.left = `${pct.toFixed(1)}%`;
    this.hoverTip.hidden = false;
  }

  destroy(): void {
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    this.unsubCrosshair?.();
    this.unsubCrosshair = null;
  }

  update(snapshot: ControllerSnapshot, activeWindow: WindowKey): void {
    this.lastSnapshot = snapshot;
    this.lastWindow = activeWindow;

    const total = Math.max(1, snapshot.totalTicks);
    const tick = Math.min(total, Math.max(0, snapshot.tick));
    const statsLen = snapshot.stats.length;
    const snapSig = snapshot.availableSnapshotTicks.join(',');
    const sig = `${this.width}|${tick}|${total}|${statsLen}|${activeWindow}|${snapSig}`;
    if (sig === this.lastSig) return;
    this.lastSig = sig;

    const W = this.width;
    const H = 50;
    const Y0 = 15;
    const Y1 = 34;
    const bandH = Y1 - Y0;
    const padX = 1;
    const innerW = Math.max(10, W - padX * 2);
    const xOf = (t: number): number => padX + (Math.min(total, Math.max(0, t)) / total) * innerW;

    this.svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    this.svg.replaceChildren();

    // 1. 未来未运行区底色
    this.svg.append(
      svgEl('rect', {
        x: padX,
        y: Y0,
        width: innerW,
        height: bandH,
        fill: 'var(--sunken)',
      }),
    );

    // 2. 已沉积五阶级岩芯堆叠
    const nowX = xOf(tick);
    const stats = snapshot.stats;
    const classCount = Math.min(5, snapshot.config?.population.classCount ?? 5);

    if (stats.length > 0 && tick > 0) {
      const maxCols = Math.min(stats.length, Math.max(40, Math.floor(innerW / 4)));
      const sampledIndices: number[] = [];
      if (stats.length <= maxCols) {
        for (let i = 0; i < stats.length; i += 1) sampledIndices.push(i);
      } else {
        sampledIndices.push(0);
        const step = (stats.length - 1) / (maxCols - 1);
        for (let i = 1; i < maxCols - 1; i += 1) {
          const idx = Math.round(i * step);
          if (idx > (sampledIndices[sampledIndices.length - 1] ?? 0) && idx < stats.length - 1) {
            sampledIndices.push(idx);
          }
        }
        sampledIndices.push(stats.length - 1);
      }

      const xs: number[] = [];
      const lower = new Array<number>(sampledIndices.length).fill(Y1);
      for (let i = 0; i < sampledIndices.length; i += 1) {
        const row = stats[sampledIndices[i]!]!;
        const tPos = i === 0 ? 0 : i === sampledIndices.length - 1 ? tick : row.tick + 1;
        xs.push(xOf(tPos));
      }

      const singleRow = stats.length === 1 ? stats[0]! : null;
      if (singleRow !== null) {
        const alive = Math.max(1, singleRow.aliveCount);
        let accY = Y1;
        for (let c = 0; c < classCount; c += 1) {
          const share = Math.min(1, Math.max(0, (singleRow.classCounts[c] ?? 0) / alive));
          const h = share * bandH;
          if (h > 0.1) {
            this.svg.append(
              svgEl('rect', {
                x: padX,
                y: (accY - h).toFixed(2),
                width: Math.max(1, nowX - padX).toFixed(2),
                height: h.toFixed(2),
                fill: `var(--c${c})`,
              }),
            );
          }
          accY -= h;
        }
      } else {
        for (let c = 0; c < classCount; c += 1) {
          const top: number[] = [];
          for (let i = 0; i < sampledIndices.length; i += 1) {
            const row = stats[sampledIndices[i]!]!;
            const alive = row.aliveCount > 0 ? row.aliveCount : 1;
            const share = Math.min(1, Math.max(0, (row.classCounts[c] ?? 0) / alive));
            top.push(Math.max(Y0, lower[i]! - share * bandH));
          }
          let d = '';
          for (let i = 0; i < xs.length; i += 1) {
            d += `${i === 0 ? 'M' : 'L'}${xs[i]!.toFixed(1)} ${top[i]!.toFixed(2)}`;
          }
          for (let i = xs.length - 1; i >= 0; i -= 1) {
            d += `L${xs[i]!.toFixed(1)} ${lower[i]!.toFixed(2)}`;
          }
          d += 'Z';
          this.svg.append(svgEl('path', { d, fill: `var(--c${c})` }));
          for (let i = 0; i < lower.length; i += 1) lower[i] = top[i]!;
        }
      }
    } else if (tick > 0) {
      this.svg.append(
        svgEl('rect', {
          x: padX,
          y: Y0,
          width: Math.max(1, nowX - padX),
          height: bandH,
          fill: 'var(--c0)',
          'fill-opacity': 0.35,
        }),
      );
    }

    // 3. Burn-in 预热段斜纹 (0..365)
    if (total > 365) {
      const burnW = Math.max(2, xOf(365) - padX);
      this.svg.append(
        svgEl('rect', {
          x: padX,
          y: Y0,
          width: burnW.toFixed(1),
          height: bandH,
          fill: `url(#${BURN_IN_PATTERN_ID})`,
        }),
      );
      if (burnW >= 36) {
        this.svg.append(
          svgEl(
            'text',
            { x: padX + 3, y: 10, class: 'ruler-label' },
            burnW >= 62 ? '预热 0–365' : '预热',
          ),
        );
      }
    }

    // 4. 选中窗口高亮罩层
    if (activeWindow !== 'all') {
      const spec = OVERVIEW_WINDOWS.find((w) => w.id === activeWindow);
      if (spec !== undefined && spec.startTick < total) {
        const xa = xOf(spec.startTick);
        const xb = xOf(spec.endTick === null ? total : Math.min(total, spec.endTick));
        this.svg.append(
          svgEl('rect', {
            x: xa.toFixed(1),
            y: Y0,
            width: Math.max(2, xb - xa).toFixed(1),
            height: bandH,
            fill: 'none',
            stroke: 'var(--now)',
            'stroke-width': 1.6,
          }),
        );
      }
    }

    // 5. 岩芯外框线
    this.svg.append(
      svgEl('rect', {
        x: padX,
        y: Y0,
        width: innerW,
        height: bandH,
        fill: 'none',
        stroke: 'var(--ink-1)',
        'stroke-width': 1,
      }),
    );

    // 6. 上方评估窗口括号（w1/w2/w3），点击切换观察窗
    for (const spec of OVERVIEW_WINDOWS) {
      if (spec.id === 'all' || spec.id === 'burnin') continue;
      if (spec.startTick >= total) continue;
      const xa = xOf(spec.startTick) + 1;
      const xb = xOf(Math.min(total, spec.endTick ?? total)) - 1;
      if (xb - xa < 20) continue;
      const isActive = activeWindow === spec.id;
      const g = svgEl('g', {
        class: 'ruler-win-bracket',
        role: 'button',
        tabindex: 0,
        'aria-label': `切换评估窗口至 ${spec.label}`,
        style: 'cursor:pointer',
      });
      const mid = (xa + xb) / 2;
      g.append(
        svgEl('path', {
          d: `M${xa.toFixed(1)} 12 V7 H${xb.toFixed(1)} V12`,
          fill: 'none',
          stroke: isActive ? 'var(--now-ink)' : 'var(--ink-2)',
          'stroke-width': isActive ? 1.5 : 1,
        }),
        svgEl('rect', {
          x: (mid - 11).toFixed(1),
          y: 2,
          width: 22,
          height: 10,
          fill: 'var(--surface)',
        }),
        svgEl(
          'text',
          {
            x: mid.toFixed(1),
            y: 10,
            'text-anchor': 'middle',
            class: isActive ? 'ruler-label-active' : 'ruler-label',
          },
          spec.shortLabel,
        ),
        svgEl('title', {}, `切换至 ${spec.label}`),
      );
      g.addEventListener('click', () => this.callbacks.onSelectWindow(spec.id));
      g.addEventListener('keydown', (e: KeyboardEvent) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          this.callbacks.onSelectWindow(spec.id);
        }
      });
      this.svg.append(g);
    }

    // 7. 底部刻度尺（长周期按年，短周期按等分 tick）
    if (total >= 730) {
      const totalYears = Math.floor(total / 365);
      const labelStep = totalYears <= 5 ? 1 : totalYears <= 12 ? 2 : 5;
      for (let yr = 0; yr <= totalYears; yr += 1) {
        const tx = Math.min(W - 1, Math.max(1, xOf(yr * 365)));
        const major = yr % labelStep === 0;
        this.svg.append(
          svgEl('line', {
            x1: tx.toFixed(1),
            x2: tx.toFixed(1),
            y1: Y1,
            y2: Y1 + (major ? 5 : 3),
            stroke: 'var(--ink-1)',
            'stroke-width': 1,
          }),
        );
        if (major && yr > 0 && tx < W - 26) {
          this.svg.append(
            svgEl(
              'text',
              { x: tx.toFixed(1), y: H - 2, 'text-anchor': 'middle', class: 'ruler-label' },
              `${yr}年`,
            ),
          );
        }
      }
    } else {
      const steps = 4;
      for (let i = 0; i <= steps; i += 1) {
        const val = Math.round((total * i) / steps);
        const tx = Math.min(W - 1, Math.max(1, xOf(val)));
        this.svg.append(
          svgEl('line', {
            x1: tx.toFixed(1),
            x2: tx.toFixed(1),
            y1: Y1,
            y2: Y1 + 4,
            stroke: 'var(--ink-1)',
            'stroke-width': 1,
          }),
        );
        if (i > 0 && i < steps) {
          this.svg.append(
            svgEl(
              'text',
              { x: tx.toFixed(1), y: H - 2, 'text-anchor': 'middle', class: 'ruler-label' },
              `t${val}`,
            ),
          );
        }
      }
    }

    // 8. 快照刻度三角（附 18px 透明命中圆，避免精准点击 6px 小三角困难，同时支持键盘聚焦跳转）
    for (const st of snapshot.availableSnapshotTicks) {
      if (st > total) continue;
      const sx = xOf(st);
      const notchGroup = svgEl('g', {
        class: 'ruler-snap-notch',
        role: 'button',
        tabindex: 0,
        'aria-label': `跳转快照 Tick ${st}`,
        style: 'cursor:pointer',
      });
      notchGroup.append(
        svgEl('circle', {
          cx: sx.toFixed(1),
          cy: (Y0 + 1).toFixed(1),
          r: 9,
          fill: 'transparent',
        }),
        svgEl('path', {
          d: `M${(sx - 3.5).toFixed(1)} ${Y0 - 1.5} L${sx.toFixed(1)} ${Y0 + 3.6} L${(sx + 3.5).toFixed(1)} ${Y0 - 1.5} Z`,
          fill: 'var(--ink-1)',
          class: 'ruler-snap-triangle',
        }),
        svgEl('title', {}, `跳转快照 Tick ${st}`),
      );
      notchGroup.addEventListener('click', (e) => {
        e.stopPropagation();
        this.callbacks.onJumpSnapshot(st);
      });
      notchGroup.addEventListener('keydown', (e: KeyboardEvent) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          e.stopPropagation();
          this.callbacks.onJumpSnapshot(st);
        }
      });
      this.svg.append(notchGroup);
    }

    // 9. 悬停勘探游标线（与宏观分析所有图表同步）
    this.hoverLine = svgEl('line', {
      x1: padX,
      x2: padX,
      y1: Y0 - 2,
      y2: Y1 + 2,
      stroke: 'var(--ink-1)',
      'stroke-width': 1.2,
      'stroke-dasharray': '2 2',
      style: 'display:none;pointer-events:none',
    });
    this.svg.append(this.hoverLine);

    // 10. 勘探橙播放头与读数
    const clampedNowX = Math.min(W - 1, Math.max(1, nowX));
    this.svg.append(
      svgEl('line', {
        x1: clampedNowX.toFixed(1),
        x2: clampedNowX.toFixed(1),
        y1: 1,
        y2: H - 1,
        stroke: 'var(--now)',
        'stroke-width': 2,
      }),
    );

    const tickLabel = `t ${tick.toLocaleString()}`;
    const labelW = Math.max(42, tickLabel.length * 6.8 + 10);
    const placeLeft = clampedNowX + labelW + 4 > W;
    const lx = placeLeft ? Math.max(2, clampedNowX - labelW - 3) : clampedNowX + 3;
    this.svg.append(
      svgEl('rect', {
        x: lx.toFixed(1),
        y: 0.5,
        width: labelW.toFixed(1),
        height: 12,
        rx: 1,
        fill: 'var(--surface)',
      }),
      svgEl(
        'text',
        {
          x: (lx + 5).toFixed(1),
          y: 10,
          class: 'ruler-now-label',
        },
        tickLabel,
      ),
    );
  }
}

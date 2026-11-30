import { asAgentId, type AgentId } from '../../core/control/ids.js';
import type { TickEvent } from '../../core/events.js';
import {
  cachedClassShareSnapshot,
  computeAscendBarrier,
  computeAscendCost,
  computeAscendCrossBase,
  computeAscendCushion,
} from '../../core/legal-actions.js';
import { agentIndexFromId, type AgentState } from '../../core/model/agent.js';
import type { SimState } from '../../core/model/state.js';
import { formatNumber, formatPercent, needOf } from '../../app/view-model.js';
import { classStratumLabel, h } from '../dom.js';
import { classGlyph, drawCanvasClassGlyph } from '../strata/glyph.js';
import { createCanvasLithologyPattern, stratumMeta } from '../strata/lithology.js';
import { resolveStrataPalette, type ResolvedStrataPalette } from '../strata/palette.js';
import { separateLaneNodes } from './physics.js';

export type ArenaLayoutMode = 'wealth' | 'network';

interface NodeSprite {
  x: number;
  y: number;
  tx: number;
  ty: number;
  radius: number;
  alive: boolean;
  classIndex: number;
}

interface ActionFX {
  readonly kind: 'ascend' | 'descend' | 'compete';
  readonly targetClass: number;
  readonly fromX: number;
  readonly fromY: number;
  readonly toX: number;
  readonly toY: number;
  ttl: number;
  readonly maxTtl: number;
}

function goldenPhase(index: number, salt = 1): number {
  const raw = ((index + 1) * 0.6180339887498949 * salt) % 1;
  return raw < 0 ? raw + 1 : raw;
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

export interface LivingArenaCallbacks {
  readonly onSelectAgent: (agentId: string) => void;
  readonly onPossessAgent: (agentId: AgentId) => void;
}

/**
 * 地层剖面生态场画布（Strata Cross-Section Canvas）：
 * - 零 Math.random()，所有相位完全由确定性索引派生；
 * - 彻底移除硬编码色值，颜色与岩性纹理从 tokens.css + lithology.ts 统一解析；
 * - 五阶级水平地层带 + 左缘岩性纹理样带 + 对数财富轴 + 升阶虚线 + 右侧地层柱与对比楔形；
 * - 勘探橙只属于「此刻与化身」：外环、引线与底色描边标签。
 */
export class LivingArenaCanvas {
  readonly root: HTMLElement;
  private readonly canvas: HTMLCanvasElement;
  private readonly tooltip: HTMLElement;
  private readonly sprites = new Map<string, NodeSprite>();
  private readonly effects: ActionFX[] = [];
  private patternCacheTheme: string | null = null;
  private cachedPatterns: (CanvasPattern | null)[] = [];
  private lastEventSeqKey = '';
  private layoutMode: ArenaLayoutMode = 'wealth';
  private showAllEdges = true;
  private hoveredAgentId: string | null = null;
  private previewTargetId: string | null = null;
  private previewTargetCaption: string | null = null;
  private focusedStratum: number | null = null;
  private state: SimState | null = null;
  private selectedAgentId: string | null = null;
  private avatarId: string | null = null;
  private theme: 'obsidian' | 'paper' = 'paper';
  private rafId: number | null = null;
  private width = 820;
  private height = 400;
  private resizeObserver: ResizeObserver | null = null;

  constructor(private readonly callbacks: LivingArenaCallbacks) {
    this.canvas = h('canvas', {
      class: 'arena-canvas',
      ariaLabel: '五阶层动态社会生态画布',
    }) as HTMLCanvasElement;
    this.tooltip = h('div', { class: 'arena-tooltip', hidden: true });
    this.root = h('div', { class: 'arena-stage-wrap' }, [this.canvas, this.tooltip]);
    this.bindEvents();
  }

  setLayoutMode(mode: ArenaLayoutMode): void {
    this.layoutMode = mode;
    this.recomputeTargets();
    this.scheduleDraw();
  }

  getLayoutMode(): ArenaLayoutMode {
    return this.layoutMode;
  }

  setShowAllEdges(show: boolean): void {
    this.showAllEdges = show;
    this.scheduleDraw();
  }

  getShowAllEdges(): boolean {
    return this.showAllEdges;
  }

  setPreviewTarget(targetId: string | null, caption: string | null = null): void {
    if (this.previewTargetId === targetId && this.previewTargetCaption === caption) return;
    this.previewTargetId = targetId;
    this.previewTargetCaption = caption;
    this.scheduleDraw();
  }

  getFocusedStratum(): number | null {
    return this.focusedStratum;
  }

  setFocusedStratum(stratum: number | null): void {
    if (this.focusedStratum === stratum) return;
    this.focusedStratum = stratum;
    this.scheduleDraw();
  }

  update(
    state: SimState | null,
    events: readonly TickEvent[],
    options: {
      selectedAgentId: string | null;
      avatarId: string | null;
      theme: 'obsidian' | 'paper';
    },
  ): void {
    this.state = state;
    this.selectedAgentId = options.selectedAgentId;
    this.avatarId = options.avatarId;
    this.theme = options.theme;
    this.syncResizeObserver();
    this.recomputeTargets();
    this.ingestRecentEvents(events);
    this.scheduleDraw();
  }

  destroy(): void {
    if (this.rafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
  }

  private syncResizeObserver(): void {
    if (this.resizeObserver !== null || typeof ResizeObserver === 'undefined') return;
    this.resizeObserver = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (entry === undefined) return;
      const nextW = Math.max(280, Math.floor(entry.contentRect.width));
      const nextH =
        nextW < 440
          ? Math.max(245, Math.min(285, Math.floor(nextW * 0.72)))
          : Math.max(290, Math.min(410, Math.floor(nextW * 0.45)));
      if (Math.abs(nextW - this.width) > 2 || Math.abs(nextH - this.height) > 2) {
        this.width = nextW;
        this.height = nextH;
        this.recomputeTargets();
        this.scheduleDraw();
      }
    });
    this.resizeObserver.observe(this.root);
  }

  private bindEvents(): void {
    this.canvas.addEventListener('mousemove', (event: MouseEvent) => {
      const rect = this.canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const mx = ((event.clientX - rect.left) / rect.width) * this.width;
      const my = ((event.clientY - rect.top) / rect.height) * this.height;
      const hit = this.pickAgentAt(mx, my);
      if (hit !== this.hoveredAgentId) {
        this.hoveredAgentId = hit;
        this.scheduleDraw();
      }
      if (hit !== null && this.state !== null) {
        this.renderTooltip(hit, event.clientX - rect.left, event.clientY - rect.top);
      } else {
        this.tooltip.hidden = true;
      }
    });

    const clearHover = (): void => {
      if (this.hoveredAgentId !== null) {
        this.hoveredAgentId = null;
        this.scheduleDraw();
      }
      this.tooltip.hidden = true;
    };

    this.canvas.addEventListener('mouseleave', clearHover);
    this.canvas.addEventListener('pointercancel', clearHover);
    if (typeof window !== 'undefined') {
      window.addEventListener('blur', clearHover);
    }

    this.canvas.addEventListener('click', (event: MouseEvent) => {
      const rect = this.canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const mx = ((event.clientX - rect.left) / rect.width) * this.width;
      const my = ((event.clientY - rect.top) / rect.height) * this.height;
      const hit = this.pickAgentAt(mx, my);
      if (hit !== null) {
        this.focusedStratum = null;
        this.callbacks.onSelectAgent(hit);
        this.scheduleDraw();
        return;
      }
      // 点击左侧岩层标头切换整层高亮，再点一次或点空白区域清除
      const stratumHit = this.pickStratumHeaderAt(mx, my);
      if (stratumHit !== null) {
        this.focusedStratum = this.focusedStratum === stratumHit ? null : stratumHit;
        this.scheduleDraw();
      } else if (this.focusedStratum !== null) {
        this.focusedStratum = null;
        this.scheduleDraw();
      }
    });

    this.canvas.addEventListener('dblclick', (event: MouseEvent) => {
      const rect = this.canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const mx = ((event.clientX - rect.left) / rect.width) * this.width;
      const my = ((event.clientY - rect.top) / rect.height) * this.height;
      const hit = this.pickAgentAt(mx, my);
      if (hit !== null) {
        this.callbacks.onPossessAgent(hit as AgentId);
      }
    });
  }

  private pickAgentAt(mx: number, my: number): string | null {
    let bestId: string | null = null;
    let bestDist = 18 * 18;
    for (const [id, sprite] of this.sprites) {
      if (!sprite.alive) continue;
      const dx = mx - sprite.x;
      const dy = my - sprite.y;
      const d2 = dx * dx + dy * dy;
      const hitR = Math.max(11, sprite.radius + 5);
      if (d2 <= hitR * hitR && d2 < bestDist) {
        bestDist = d2;
        bestId = id;
      }
    }
    return bestId;
  }

  private pickStratumHeaderAt(mx: number, my: number): number | null {
    if (this.state === null) return null;
    const classCount = this.state.config.population.classCount;
    const classAlive = new Array<number>(classCount).fill(0);
    for (const agent of this.state.society.agents) {
      if (agent.alive) classAlive[agent.classIndex] = (classAlive[agent.classIndex] ?? 0) + 1;
    }
    const geom = this.laneGeometry(classCount, classAlive);
    if (mx > geom.plotLeft) return null;
    for (let c = 0; c < classCount; c += 1) {
      const lane = geom.lanes[c];
      if (lane !== undefined && my >= lane.y0 && my <= lane.y0 + lane.h) {
        return c;
      }
    }
    return null;
  }

  private renderTooltip(agentId: string, relX: number, relY: number): void {
    if (this.state === null) return;
    let agent: AgentState | undefined;
    try {
      agent = this.state.society.agents[agentIndexFromId(asAgentId(agentId))];
    } catch {
      agent = this.state.society.agents.find((a) => a.id === agentId);
    }
    if (agent === undefined) {
      this.tooltip.hidden = true;
      return;
    }
    const need = needOf(this.state.config, this.state, agent);
    const needRatio = need === null || need === 0 ? null : agent.value / need;
    const isAvatar = agent.id === this.avatarId;
    this.tooltip.replaceChildren(
      h('div', { class: 'arena-tip-head' }, [
        h('span', { class: 'actions-row' }, [
          classGlyph(agent.classIndex, 11),
          h('strong', { class: 'mono', text: agent.id }),
        ]),
        h('span', {
          class: isAvatar ? 'arena-tip-tag is-avatar' : 'arena-tip-tag',
          text: isAvatar ? '你的化身' : classStratumLabel(agent.classIndex),
        }),
      ]),
      h('div', {
        class: 'arena-tip-row',
        text: `财富 V ${formatNumber(agent.value, 2)} · 需求覆盖 ${formatPercent(needRatio, 0)}`,
      }),
      h('div', {
        class: 'arena-tip-row',
        text: `余命 ${Math.round(agent.remainingLife / 365)}年 · 邻居 ${agent.ties.length} · 单击检视 / 双击附身`,
      }),
    );
    const left = Math.min(Math.max(8, relX + 14), Math.max(8, this.width - 250));
    const top = Math.min(Math.max(8, relY - 12), Math.max(8, this.height - 86));
    this.tooltip.style.left = `${left}px`;
    this.tooltip.style.top = `${top}px`;
    this.tooltip.hidden = false;
  }

  private laneGeometry(
    classCount: number,
    classAlive: readonly number[],
  ): {
    readonly left: number;
    readonly swatchW: number;
    readonly plotLeft: number;
    readonly right: number;
    readonly colX: number;
    readonly colW: number;
    readonly showColumn: boolean;
    readonly top: number;
    readonly axisY: number;
    readonly lanes: readonly { readonly y0: number; readonly h: number }[];
  } {
    const compactWidth = this.width < 540;
    const left = compactWidth ? 60 : 104;
    const swatchW = compactWidth ? 12 : 22;
    const showColumn = this.width >= 520;
    const colW = 24;
    const right = showColumn ? this.width - 110 : this.width - 48;
    const colX = right + 22;
    const top = 8;
    const axisY = this.height - 24;
    const usableH = Math.max(120, axisY - top);

    const emptyCount = classAlive.filter((n) => n === 0).length;
    const collapsedH = 26;
    const activeCount = Math.max(0, classCount - emptyCount);
    const activeH =
      activeCount > 0
        ? Math.max(collapsedH, (usableH - emptyCount * collapsedH) / activeCount)
        : usableH / Math.max(1, classCount);

    const lanes: { y0: number; h: number }[] = new Array(classCount);
    let cursorY = top;
    for (let visualRow = 0; visualRow < classCount; visualRow += 1) {
      const c = classCount - 1 - visualRow;
      const hVal = activeCount > 0 && (classAlive[c] ?? 0) === 0 ? collapsedH : activeH;
      lanes[c] = { y0: cursorY, h: hVal };
      cursorY += hVal;
    }
    return {
      left,
      swatchW,
      plotLeft: left + swatchW + 6,
      right,
      colX,
      colW,
      showColumn,
      top,
      axisY,
      lanes,
    };
  }

  private computeMaxLog10(classCount: number): number {
    if (this.state === null) return 3.6;
    let maxLog = 2.6;
    for (const agent of this.state.society.agents) {
      if (!agent.alive) continue;
      const lv = Math.log10(1 + Math.max(0, agent.value));
      if (lv > maxLog) maxLog = lv;
    }
    for (let c = 0; c < classCount - 1; c += 1) {
      const th = this.classAscendThreshold(c);
      if (th !== null && th > 0) {
        const lv = Math.log10(1 + th) * 1.07;
        if (lv > maxLog) maxLog = lv;
      }
    }
    return Math.max(2.6, maxLog);
  }

  private recomputeTargets(): void {
    if (this.state === null) {
      this.sprites.clear();
      return;
    }
    const agents = this.state.society.agents;
    const classCount = this.state.config.population.classCount;
    const classAlive = new Array<number>(classCount).fill(0);
    for (const agent of agents) {
      if (agent.alive) classAlive[agent.classIndex] = (classAlive[agent.classIndex] ?? 0) + 1;
    }
    const geom = this.laneGeometry(classCount, classAlive);
    const innerW = Math.max(60, geom.right - geom.plotLeft - 14);
    const maxLog10 = this.computeMaxLog10(classCount);
    const popScale = agents.length > 300 ? 0.68 : agents.length > 120 ? 0.84 : 1;

    for (let idx = 0; idx < agents.length; idx += 1) {
      const agent = agents[idx];
      if (agent === undefined) continue;
      const lane = geom.lanes[agent.classIndex] ?? { y0: 16, h: 48 };
      const laneCenterY = lane.y0 + lane.h * 0.5;
      const jitterY = (goldenPhase(idx, 2.71) - 0.5) * Math.max(8, lane.h * 0.56);
      const ty = laneCenterY + jitterY;

      let tx: number;
      if (this.layoutMode === 'wealth') {
        if (agent.value <= 0.01) {
          // 修正 t=0 全员零财富挤在左缘的问题：确定性散开在起步观测区，纯 UI 排布不改数值
          const startSpread = Math.min(180, innerW * 0.28);
          tx = geom.plotLeft + 8 + goldenPhase(idx, 5.13) * startSpread;
        } else {
          const ratio = Math.min(1, Math.log10(1 + Math.max(0, agent.value)) / maxLog10);
          tx = geom.plotLeft + 8 + ratio * innerW;
        }
      } else {
        const phaseX = goldenPhase(idx, 1.37);
        const degreeShift =
          (agent.ties.length / Math.max(1, this.state.config.network.maxDegree) - 0.5) * 0.08;
        const clamped = Math.min(0.96, Math.max(0.04, phaseX + degreeShift));
        tx = geom.plotLeft + 8 + clamped * innerW;
      }

      const baseR =
        (3.4 + Math.min(3.6, (Math.log10(1 + Math.max(0, agent.value)) / maxLog10) * 3.4)) *
        popScale;
      const existing = this.sprites.get(agent.id);
      if (existing === undefined) {
        this.sprites.set(agent.id, {
          x: tx,
          y: ty,
          tx,
          ty,
          radius: baseR,
          alive: agent.alive,
          classIndex: agent.classIndex,
        });
      } else {
        existing.tx = tx;
        existing.ty = ty;
        existing.radius = baseR;
        existing.alive = agent.alive;
        existing.classIndex = agent.classIndex;
      }
    }

    // 每层地层带内运行确定性碰撞分离，防止节点重叠
    for (let c = 0; c < classCount; c += 1) {
      const lane = geom.lanes[c] ?? { y0: 16, h: 48 };
      const laneSprites: {
        sprite: NodeSprite;
        node: {
          x: number;
          y: number;
          radius: number;
          minX: number;
          maxX: number;
          minY: number;
          maxY: number;
        };
      }[] = [];
      for (const agent of agents) {
        if (!agent.alive || agent.classIndex !== c) continue;
        const sp = this.sprites.get(agent.id);
        if (sp === undefined) continue;
        laneSprites.push({
          sprite: sp,
          node: {
            x: sp.tx,
            y: sp.ty,
            radius: sp.radius,
            minX: geom.plotLeft + sp.radius + 3,
            maxX: geom.right - sp.radius - 6,
            minY: lane.y0 + sp.radius + 4,
            maxY: lane.y0 + lane.h - sp.radius - 4,
          },
        });
      }
      if (laneSprites.length > 1 && laneSprites.length <= 180) {
        separateLaneNodes(laneSprites.map((item) => item.node));
        for (const item of laneSprites) {
          item.sprite.tx = item.node.x;
          item.sprite.ty = item.node.y;
        }
      }
    }
  }

  private classAscendThreshold(classIndex: number): number | null {
    if (this.state === null) return null;
    const config = this.state.config;
    if (classIndex >= config.population.classCount - 1) return null;
    try {
      const dummy = { classIndex, maxClassIndex: classIndex };
      const cost = computeAscendCost(
        config,
        dummy,
        this.state.society.eByClass,
        this.state.society.openness,
        this.state.society.refIncome,
        cachedClassShareSnapshot(this.state.society.agents, config.population.classCount),
      );
      if (cost === null) return null;
      const cushion = computeAscendCushion(
        config,
        classIndex + 1,
        this.state.society.eByClass,
        this.state.society.refIncome,
      );
      const base = computeAscendCrossBase(
        config,
        dummy,
        this.state.society.eByClass,
        this.state.society.refIncome,
      );
      const barrier =
        base === null
          ? 0
          : computeAscendBarrier(
              config,
              classIndex,
              base.crossBase,
              this.state.society.occupancyPressure,
            );
      return cost + cushion + barrier;
    } catch {
      return null;
    }
  }

  private ingestRecentEvents(events: readonly TickEvent[]): void {
    if (events.length === 0) {
      this.lastEventSeqKey = '';
      return;
    }
    if (prefersReducedMotion()) return;
    const last = events[events.length - 1];
    if (last === undefined) return;
    const key = `${last.tick}:${last.seq}`;
    if (key === this.lastEventSeqKey) return;
    this.lastEventSeqKey = key;

    const targetTick = last.tick;
    let added = 0;
    for (let i = events.length - 1; i >= 0 && added < 20; i -= 1) {
      const ev = events[i];
      if (ev === undefined || ev.tick < targetTick) break;
      if (ev.type === 'class_ascended') {
        const sp = this.sprites.get(ev.agentId);
        if (sp !== undefined) {
          this.effects.push({
            kind: 'ascend',
            targetClass: ev.to,
            fromX: sp.x,
            fromY: sp.y,
            toX: sp.tx,
            toY: sp.ty,
            ttl: 28,
            maxTtl: 28,
          });
          added += 1;
        }
      } else if (ev.type === 'class_descended') {
        const sp = this.sprites.get(ev.agentId);
        if (sp !== undefined) {
          this.effects.push({
            kind: 'descend',
            targetClass: ev.to,
            fromX: sp.x,
            fromY: sp.y,
            toX: sp.tx,
            toY: sp.ty,
            ttl: 24,
            maxTtl: 24,
          });
          added += 1;
        }
      } else if (ev.type === 'competition_resolved') {
        const a = this.sprites.get(ev.initiatorId);
        const b = this.sprites.get(ev.targetId);
        if (a !== undefined && b !== undefined) {
          this.effects.push({
            kind: 'compete',
            targetClass: b.classIndex,
            fromX: a.x,
            fromY: a.y,
            toX: b.x,
            toY: b.y,
            ttl: 18,
            maxTtl: 18,
          });
          added += 1;
        }
      }
    }
    if (this.effects.length > 40) {
      this.effects.splice(0, this.effects.length - 40);
    }
  }

  private ensurePatterns(
    ctx: CanvasRenderingContext2D,
    pal: ResolvedStrataPalette,
  ): readonly (CanvasPattern | null)[] {
    if (this.patternCacheTheme !== pal.theme || this.cachedPatterns.length !== 5) {
      this.patternCacheTheme = pal.theme;
      this.cachedPatterns = [0, 1, 2, 3, 4].map((c) =>
        createCanvasLithologyPattern(ctx, c, pal.patStroke, pal.patFill),
      );
    }
    return this.cachedPatterns;
  }

  private scheduleDraw(): void {
    if (this.rafId !== null) return;
    if (typeof requestAnimationFrame !== 'function') {
      this.drawFrame();
      return;
    }
    this.rafId = requestAnimationFrame(() => {
      this.rafId = null;
      const needsMore = this.drawFrame();
      if (needsMore) this.scheduleDraw();
    });
  }

  private drawFrame(): boolean {
    if (typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent)) {
      return false;
    }
    let ctx: CanvasRenderingContext2D | null = null;
    try {
      ctx = this.canvas.getContext('2d');
    } catch {
      ctx = null;
    }
    if (ctx === null) return false;

    const pal = resolveStrataPalette(this.theme);
    const patterns = this.ensurePatterns(ctx, pal);
    const reduced = prefersReducedMotion();

    const dpr = typeof window !== 'undefined' ? Math.min(2, window.devicePixelRatio || 1) : 1;
    const targetW = Math.round(this.width * dpr);
    const targetH = Math.round(this.height * dpr);
    if (this.canvas.width !== targetW || this.canvas.height !== targetH) {
      this.canvas.width = targetW;
      this.canvas.height = targetH;
    }

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.fillStyle = pal.surface;
    ctx.fillRect(0, 0, this.width, this.height);

    if (this.state === null) {
      ctx.fillStyle = pal.ink3;
      ctx.font = `13px ${pal.fontUi}`;
      ctx.textAlign = 'center';
      ctx.fillText(
        '按 Space 运行，或选择右侧探索卷宗唤醒地层剖面',
        this.width / 2,
        this.height / 2,
      );
      ctx.restore();
      return false;
    }

    const config = this.state.config;
    const classCount = config.population.classCount;
    const classAlive = new Array<number>(classCount).fill(0);
    for (const agent of this.state.society.agents) {
      if (agent.alive) classAlive[agent.classIndex] = (classAlive[agent.classIndex] ?? 0) + 1;
    }
    const totalAlive = classAlive.reduce((a, b) => a + b, 0);
    const geom = this.laneGeometry(classCount, classAlive);
    const innerW = Math.max(60, geom.right - geom.plotLeft - 14);
    const maxLog10 = this.computeMaxLog10(classCount);
    const compactWidth = this.width < 540;

    // 1. 绘制五层水平地层带、左缘岩性样带、层理线与升阶门槛虚线
    for (let c = 0; c < classCount; c += 1) {
      const lane = geom.lanes[c] ?? { y0: 16, h: 48 };
      const y0 = lane.y0;
      const laneH = lane.h;
      const compactLane = laneH < 36;
      const color = pal.classes[c] ?? pal.classes[0];
      const meta = stratumMeta(c);

      // 整条地层带淡矿物底色（选中整层高亮时提升对比度）
      const stratumActive = this.focusedStratum === c;
      const stratumDimmed = this.focusedStratum !== null && !stratumActive;
      ctx.save();
      ctx.globalAlpha = stratumActive
        ? pal.bandAlpha * 1.9
        : stratumDimmed
          ? pal.bandAlpha * 0.45
          : pal.bandAlpha;
      ctx.fillStyle = color;
      ctx.fillRect(geom.left, y0, geom.right - geom.left, laneH);
      if (stratumActive) {
        ctx.globalAlpha = 1;
        ctx.fillStyle = pal.now;
        ctx.fillRect(0, y0 + 2, 3, Math.max(4, laneH - 4));
      }
      ctx.restore();

      // 左缘岩性纹理样带（颜色 × 岩性花纹双重编码）
      ctx.save();
      ctx.fillStyle = color;
      ctx.globalAlpha = 0.56;
      ctx.fillRect(geom.left, y0, geom.swatchW, laneH);
      ctx.globalAlpha = 1;
      const pat = patterns[c];
      if (pat !== null && pat !== undefined) {
        ctx.fillStyle = pat;
        ctx.fillRect(geom.left, y0, geom.swatchW, laneH);
      }
      ctx.restore();

      // 水平层理分割线
      ctx.strokeStyle = pal.rule2;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(geom.left, y0 + laneH + 0.5);
      ctx.lineTo(geom.right, y0 + laneH + 0.5);
      ctx.stroke();

      // 左侧地层标头：矢量几何符号 + C0..C4 + 岩名 + E 系数
      const labelY = compactLane ? y0 + laneH * 0.5 + 3 : y0 + 22;
      drawCanvasClassGlyph(ctx, c, compactWidth ? 10 : 14, labelY - 3, 4.5, color, pal.ink1);

      ctx.textAlign = 'left';
      ctx.fillStyle = pal.ink1;
      ctx.font = `700 12px ${pal.fontUi}`;
      ctx.fillText(`C${c}`, compactWidth ? 20 : 25, labelY);

      if (!compactWidth) {
        ctx.fillStyle = pal.ink3;
        ctx.font = `500 11px ${pal.fontUi}`;
        ctx.fillText(meta.rockName, 46, labelY);
      }

      if (!compactLane) {
        ctx.fillStyle = pal.ink3;
        ctx.font = `500 10px ${pal.fontData}`;
        const envVal = this.state.society.eByClass[c] ?? 1;
        ctx.fillText(`E ${envVal.toFixed(2)}`, compactWidth ? 20 : 25, labelY + 14);
      }

      // 财富模式下画出向上跨越门槛虚线（采用目标地层矿物色）
      if (this.layoutMode === 'wealth' && c < classCount - 1) {
        const threshold = this.classAscendThreshold(c);
        if (threshold !== null && threshold > 0) {
          const tx = geom.plotLeft + 8 + Math.min(1, Math.log10(1 + threshold) / maxLog10) * innerW;
          const targetColor = pal.classes[c + 1] ?? color;
          ctx.save();
          ctx.strokeStyle = targetColor;
          ctx.setLineDash([3, 3]);
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.moveTo(tx, y0 + 4);
          ctx.lineTo(tx, y0 + laneH - 4);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.fillStyle = pal.ink2;
          ctx.font = `600 10px ${pal.fontData}`;
          const flipLeft = tx > geom.right - 92;
          ctx.textAlign = flipLeft ? 'right' : 'left';
          ctx.fillText(
            `升 C${c + 1} · ${formatNumber(threshold, 0)}`,
            flipLeft ? tx - 5 : tx + 5,
            y0 + 13,
          );
          ctx.restore();
        }
      }
    }

    // 纵轴与底轴主规则线
    ctx.strokeStyle = pal.ink1;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(geom.left, geom.top);
    ctx.lineTo(geom.left, geom.axisY);
    ctx.stroke();

    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(geom.left, geom.axisY + 0.5);
    ctx.lineTo(geom.right, geom.axisY + 0.5);
    ctx.stroke();

    // 底部对数财富刻度
    ctx.fillStyle = pal.ink3;
    ctx.font = `500 10px ${pal.fontData}`;
    if (this.layoutMode === 'wealth') {
      const candidates: readonly [number, string][] = [
        [1, '1'],
        [10, '10'],
        [100, '100'],
        [1000, '1k'],
        [10000, '10k'],
      ];
      for (const [val, label] of candidates) {
        const lv = Math.log10(1 + val);
        if (lv > maxLog10 * 0.96) continue;
        const x = geom.plotLeft + 8 + (lv / maxLog10) * innerW;
        if (x > geom.right - 74) continue;
        ctx.strokeStyle = pal.ink1;
        ctx.beginPath();
        ctx.moveTo(x, geom.axisY);
        ctx.lineTo(x, geom.axisY + 4);
        ctx.stroke();
        ctx.textAlign = 'center';
        ctx.fillText(label, x, geom.axisY + 14);
      }
      ctx.textAlign = 'right';
      ctx.fillText('财富 V · 对数', geom.right, geom.axisY + 14);
    } else {
      ctx.textAlign = 'right';
      ctx.fillText('社会关系星群相位', geom.right, geom.axisY + 14);
    }

    // 2. 右侧地层柱（Stratigraphic Column）与对比楔形
    if (geom.showColumn && totalAlive > 0) {
      const colH = geom.axisY - geom.top;
      let accY = geom.axisY;
      const columnLabels: { c: number; count: number; y: number }[] = [];
      for (let c = 0; c < classCount; c += 1) {
        const count = classAlive[c] ?? 0;
        const hSlice = (count / totalAlive) * colH;
        const s0 = accY - hSlice;
        const s1 = accY;
        accY = s0;
        const lane = geom.lanes[c] ?? { y0: 16, h: 48 };
        const color = pal.classes[c] ?? pal.classes[0];

        // 对比楔形连接左侧地层带与右侧柱状段
        if (hSlice > 0.5) {
          ctx.save();
          ctx.fillStyle = color;
          ctx.globalAlpha = 0.065;
          ctx.beginPath();
          ctx.moveTo(geom.right, lane.y0);
          ctx.lineTo(geom.colX, s0);
          ctx.lineTo(geom.colX, s1);
          ctx.lineTo(geom.right, lane.y0 + lane.h);
          ctx.closePath();
          ctx.fill();
          ctx.restore();

          // 柱状段填充 + 岩性纹理
          ctx.save();
          ctx.fillStyle = color;
          ctx.fillRect(geom.colX, s0, geom.colW, hSlice);
          const pat = patterns[c];
          if (pat !== null && pat !== undefined) {
            ctx.fillStyle = pat;
            ctx.fillRect(geom.colX, s0, geom.colW, hSlice);
          }
          ctx.strokeStyle = pal.surface;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(geom.colX, s0);
          ctx.lineTo(geom.colX + geom.colW, s0);
          ctx.stroke();
          ctx.restore();
        }

        if (count > 0) {
          columnLabels.push({ c, count, y: (s0 + s1) * 0.5 + 3.5 });
        }
      }

      // 柱右标签防重叠（自底向上保持 ≥12px 垂直间距，薄顶层 C4 亦完整显示）
      let prevY = geom.axisY + 4;
      for (const lbl of columnLabels) {
        const clampedY = Math.max(geom.top + 9, Math.min(lbl.y, prevY - 12));
        prevY = clampedY;
        ctx.fillStyle = pal.ink2;
        ctx.font = `600 10.5px ${pal.fontData}`;
        ctx.textAlign = 'left';
        ctx.fillText(`C${lbl.c} ${lbl.count}`, geom.colX + geom.colW + 7, clampedY);
      }
      ctx.strokeStyle = pal.ink1;
      ctx.lineWidth = 1;
      ctx.strokeRect(geom.colX + 0.5, geom.top + 0.5, geom.colW, colH);

      ctx.fillStyle = pal.ink3;
      ctx.font = `500 10px ${pal.fontData}`;
      ctx.textAlign = 'left';
      ctx.fillText(`地层柱 · ${totalAlive}人`, geom.colX, geom.axisY + 14);
    } else if (!geom.showColumn) {
      // 窄屏右侧紧凑人数
      for (let c = 0; c < classCount; c += 1) {
        const lane = geom.lanes[c] ?? { y0: 16, h: 48 };
        ctx.fillStyle = pal.ink2;
        ctx.font = `600 10px ${pal.fontData}`;
        ctx.textAlign = 'left';
        ctx.fillText(`${classAlive[c] ?? 0}人`, geom.right + 6, lane.y0 + lane.h * 0.5 + 3);
      }
    }

    // 3. 推进精灵平滑插值
    let stillMoving = false;
    for (const sprite of this.sprites.values()) {
      const dx = sprite.tx - sprite.x;
      const dy = sprite.ty - sprite.y;
      if (!reduced && (Math.abs(dx) > 0.35 || Math.abs(dy) > 0.35)) {
        sprite.x += dx * 0.24;
        sprite.y += dy * 0.24;
        stillMoving = true;
      } else {
        sprite.x = sprite.tx;
        sprite.y = sprite.ty;
      }
    }

    // 4. 绘制社会关系连边（淡中性墨线，跨层焦点边用金矿色强调）
    const focusId = this.hoveredAgentId ?? this.selectedAgentId ?? this.avatarId;
    const drawGlobalEdges = this.showAllEdges && totalAlive <= 140;

    for (const agent of this.state.society.agents) {
      if (!agent.alive) continue;
      const spA = this.sprites.get(agent.id);
      if (spA === undefined) continue;
      for (const neighborId of agent.ties) {
        if (agent.id >= neighborId) continue;
        const isFocusedEdge = focusId !== null && (agent.id === focusId || neighborId === focusId);
        if (!drawGlobalEdges && !isFocusedEdge) continue;
        const spB = this.sprites.get(neighborId);
        if (spB === undefined || !spB.alive) continue;
        const cross = spA.classIndex !== spB.classIndex;
        ctx.save();
        ctx.beginPath();
        if (cross) {
          const midX = (spA.x + spB.x) * 0.5 + (spA.y - spB.y) * 0.1;
          const midY = (spA.y + spB.y) * 0.5;
          ctx.moveTo(spA.x, spA.y);
          ctx.quadraticCurveTo(midX, midY, spB.x, spB.y);
        } else {
          ctx.moveTo(spA.x, spA.y);
          ctx.lineTo(spB.x, spB.y);
        }
        ctx.strokeStyle = isFocusedEdge ? (cross ? pal.classes[4] : pal.ink1) : pal.ink2;
        ctx.globalAlpha = isFocusedEdge ? 0.72 : cross ? 0.17 : 0.12;
        ctx.lineWidth = isFocusedEdge ? 1.5 : 0.75;
        ctx.stroke();
        ctx.restore();
      }
    }

    // 5. 全站唯一作者化动效时刻：升降阶流光曲线与竞争虚线弧
    for (let i = this.effects.length - 1; i >= 0; i -= 1) {
      const fx = this.effects[i];
      if (fx === undefined) continue;
      const alpha = fx.ttl / fx.maxTtl;
      ctx.save();
      ctx.globalAlpha = Math.min(1, alpha * 0.92);
      if (fx.kind === 'compete') {
        const midX = (fx.fromX + fx.toX) * 0.5;
        const midY = Math.min(fx.fromY, fx.toY) - 20;
        ctx.strokeStyle = pal.ink2;
        ctx.setLineDash([2, 3]);
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(fx.fromX, fx.fromY);
        ctx.quadraticCurveTo(midX, midY, fx.toX, fx.toY);
        ctx.stroke();
      } else {
        const trailColor =
          fx.kind === 'ascend' ? (pal.classes[fx.targetClass] ?? pal.classes[2]) : pal.nowInk;
        ctx.strokeStyle = trailColor;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(fx.fromX, fx.fromY);
        ctx.bezierCurveTo(fx.fromX + 26, fx.fromY - 8, fx.toX - 20, fx.toY + 18, fx.toX, fx.toY);
        ctx.stroke();
        // 终点波纹环
        ctx.beginPath();
        ctx.arc(fx.toX, fx.toY, 5 + (1 - alpha) * 12, 0, Math.PI * 2);
        ctx.lineWidth = 1.4;
        ctx.stroke();
      }
      ctx.restore();
      fx.ttl -= 1;
      if (fx.ttl <= 0) {
        this.effects.splice(i, 1);
      } else {
        stillMoving = true;
      }
    }

    // 6. 绘制已故个体（淡墨色 × 记号，不套红绿）
    if (totalAlive <= 180) {
      ctx.save();
      ctx.strokeStyle = pal.ink3;
      ctx.lineWidth = 1.1;
      ctx.globalAlpha = 0.55;
      for (const agent of this.state.society.agents) {
        if (agent.alive) continue;
        const sp = this.sprites.get(agent.id);
        if (sp === undefined) continue;
        ctx.beginPath();
        ctx.moveTo(sp.x - 2.6, sp.y - 2.6);
        ctx.lineTo(sp.x + 2.6, sp.y + 2.6);
        ctx.moveTo(sp.x + 2.6, sp.y - 2.6);
        ctx.lineTo(sp.x - 2.6, sp.y + 2.6);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 7. 绘制存活个体节点（Focus Dimming + 勘探橙化身外环与带描边引线）
    const focusAgent =
      focusId === null ? undefined : this.state.society.agents.find((a) => a.id === focusId);
    const focusNeighbors = new Set<string>(focusAgent?.ties ?? []);
    const hasFocus = focusId !== null && focusAgent !== undefined && focusAgent.alive;

    let avatarDraw: { x: number; y: number; r: number; id: string; classIndex: number } | null =
      null;

    for (const agent of this.state.society.agents) {
      const sp = this.sprites.get(agent.id);
      if (sp === undefined || !agent.alive) continue;
      const color = pal.classes[agent.classIndex] ?? pal.classes[0];
      const isSelected = agent.id === this.selectedAgentId;
      const isHovered = agent.id === this.hoveredAgentId;
      const isAvatar = agent.id === this.avatarId;
      const inFocusScope =
        this.focusedStratum !== null
          ? agent.classIndex === this.focusedStratum || isAvatar
          : !hasFocus || agent.id === focusId || focusNeighbors.has(agent.id);

      // 濒临被动跌落警告虚线环
      if (
        inFocusScope &&
        agent.belowNeedStreak >= Math.max(3, Math.floor(config.need.belowNeedLimit * 0.5))
      ) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, sp.radius + 3.5, 0, Math.PI * 2);
        ctx.strokeStyle = pal.warn;
        ctx.setLineDash([2, 2]);
        ctx.lineWidth = 1.3;
        ctx.stroke();
        ctx.restore();
      }

      // 主圆体 + 浅色表面描边隔离
      ctx.save();
      ctx.globalAlpha = !inFocusScope ? 0.28 : isSelected || isHovered || isAvatar ? 1 : 0.92;
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, sp.radius, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
      ctx.strokeStyle = isAvatar ? pal.ink1 : pal.surface;
      ctx.lineWidth = isAvatar ? 1.4 : 1;
      ctx.stroke();
      ctx.restore();

      // 生命余量细弧（小人口清晰展示）
      if (totalAlive <= 200 && agent.initialLife > 0 && inFocusScope) {
        const lifeFrac = Math.min(1, Math.max(0, agent.remainingLife / agent.initialLife));
        ctx.save();
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, sp.radius + 2.2, -Math.PI / 2, -Math.PI / 2 + lifeFrac * Math.PI * 2);
        ctx.strokeStyle = pal.ink3;
        ctx.globalAlpha = 0.45;
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.restore();
      }

      if (isAvatar) {
        avatarDraw = {
          x: sp.x,
          y: sp.y,
          r: sp.radius,
          id: agent.id,
          classIndex: agent.classIndex,
        };
      } else if (isSelected || isHovered) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, sp.radius + 4.5, 0, Math.PI * 2);
        ctx.strokeStyle = pal.ink1;
        ctx.lineWidth = 1.6;
        ctx.stroke();
        ctx.restore();
      }
    }

    // 8. 竞争瞄准预演弧线（悬停底部竞争卡时高亮目标）
    if (this.previewTargetId !== null && this.avatarId !== null) {
      const src = this.sprites.get(this.avatarId);
      const dst = this.sprites.get(this.previewTargetId);
      if (src !== undefined && dst !== undefined && src.alive && dst.alive) {
        ctx.save();
        const midX = (src.x + dst.x) * 0.5;
        const midY = (src.y + dst.y) * 0.5 - Math.max(24, Math.abs(src.x - dst.x) * 0.16);
        ctx.beginPath();
        ctx.moveTo(src.x, src.y);
        ctx.quadraticCurveTo(midX, midY, dst.x, dst.y);
        ctx.strokeStyle = pal.ink1;
        ctx.lineWidth = 1.8;
        ctx.setLineDash([4, 3]);
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(dst.x, dst.y, dst.radius + 6.5, 0, Math.PI * 2);
        ctx.setLineDash([]);
        ctx.strokeStyle = pal.now;
        ctx.lineWidth = 2;
        ctx.stroke();

        // 悬停竞争卡时，在瞄准弧中点直接浮现战术胜率/损益微标
        if (this.previewTargetCaption !== null && this.previewTargetCaption !== '') {
          const cap = this.previewTargetCaption;
          ctx.font = `600 10.5px ${pal.fontData}`;
          const tw = ctx.measureText(cap).width;
          const bx = Math.min(geom.right - tw - 16, Math.max(geom.plotLeft + 4, midX - tw / 2 - 6));
          const by = Math.max(geom.top + 4, midY - 12);
          ctx.fillStyle = pal.surface;
          ctx.fillRect(bx, by, tw + 12, 18);
          ctx.strokeStyle = pal.now;
          ctx.lineWidth = 1.2;
          ctx.strokeRect(bx + 0.5, by + 0.5, tw + 11, 17);
          ctx.fillStyle = pal.ink1;
          ctx.textAlign = 'left';
          ctx.fillText(cap, bx + 6, by + 12.5);
        }
        ctx.restore();
      }
    }

    // 9. 最顶层绘制勘探橙化身外环 + 带底色描边引线标签，避免被连边遮挡
    if (avatarDraw !== null) {
      const { x, y, r, id } = avatarDraw;
      ctx.save();
      ctx.beginPath();
      ctx.arc(x, y, Math.max(9.5, r + 5), 0, Math.PI * 2);
      ctx.strokeStyle = pal.now;
      ctx.lineWidth = 2.2;
      ctx.stroke();

      const placeLeft = x > geom.right - 104;
      const placeBelow = y < geom.top + 32;
      const dx = placeLeft ? -14 : 14;
      const dy = placeBelow ? 14 : -14;
      const elbowX = x + dx;
      const elbowY = y + dy;
      const tipX = elbowX + (placeLeft ? -8 : 8);

      ctx.strokeStyle = pal.now;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(x + (placeLeft ? -7 : 7), y + (placeBelow ? 7 : -7));
      ctx.lineTo(elbowX, elbowY);
      ctx.lineTo(tipX, elbowY);
      ctx.stroke();

      const label = `你 · ${id}`;
      ctx.font = `700 11px ${pal.fontUi}`;
      ctx.textAlign = placeLeft ? 'right' : 'left';
      ctx.lineJoin = 'round';
      ctx.lineWidth = 4;
      ctx.strokeStyle = pal.surface;
      ctx.strokeText(label, tipX + (placeLeft ? -3 : 3), elbowY + 4);
      ctx.fillStyle = pal.nowInk;
      ctx.fillText(label, tipX + (placeLeft ? -3 : 3), elbowY + 4);
      ctx.restore();
    }

    ctx.restore();
    return stillMoving;
  }
}

import type { AgentId } from '../../core/control/ids.js';
import type { TickEvent } from '../../core/events.js';
import { SANDBOX_SCENARIOS, type SandboxScenario } from '../../app/presets.js';
import type { AvatarDecisionPrompt, ControllerSnapshot } from '../../app/types.js';
import {
  agentDetail,
  agentLifeTimeline,
  agentMechanismAnatomy,
  eventViews,
  formatNumber,
  formatPercent,
  previewCompetition,
} from '../../app/view-model.js';
import { LivingArenaCanvas } from '../arena/living-canvas.js';
import {
  renderAccumulationAnatomy,
  renderAscentWaterfall,
  renderDrillCoreStrip,
} from '../charts/mechanism-mini.js';
import { icon } from '../components/icon.js';
import { classStratumLabel, h } from '../dom.js';
import { classGlyph, directionGlyph } from '../strata/glyph.js';
import type { StratifyApp } from '../app.js';

/**
 * 社会分层生态场（Strata Field Workspace）：
 * 持久挂载实例，状态推进时仅做增量 DOM/Canvas 同步，零闪烁、零失焦。
 * - 左主区：地层剖面画布 + 首屏可见的命运抉择规则线托盘；
 * - 右侧栏：化身钻孔记录（岩芯条 + 规则线台账）+ 编年 + 探索卷宗（无卡片套卡片）。
 */
export class SandboxView {
  readonly root: HTMLElement;
  private readonly arena: LivingArenaCanvas;
  private readonly scenarioBar: HTMLElement;
  private readonly goalBanner: HTMLElement;
  private readonly stageSubtitle: HTMLElement;
  private readonly layoutWealthBtn: HTMLButtonElement;
  private readonly layoutNetworkBtn: HTMLButtonElement;
  private readonly toggleEdgesBtn: HTMLButtonElement;
  private readonly toggleDrawerBtn: HTMLButtonElement;
  private readonly drawerHost: HTMLElement;
  private readonly decisionOverlay: HTMLElement;
  private readonly avatarBody: HTMLElement;
  private readonly chronicleBody: HTMLElement;
  private drawerOpen = true;
  private activeScenarioId: string | null = null;
  private lastPromptKey = '';
  private submittedPromptKey = '';
  private lastEpilogueKey = '';
  private trackedRunId: string | null = null;
  private readonly notableEventMap = new Map<string, TickEvent>();
  private lastTurn: {
    readonly tick: number;
    readonly agentId: string;
    readonly action: string;
    readonly valueBefore: number;
    readonly classBefore: number;
  } | null = null;

  constructor(private readonly app: StratifyApp) {
    this.arena = new LivingArenaCanvas({
      onSelectAgent: (id) => {
        this.app.selectAgent(id);
      },
      onPossessAgent: (id) => {
        this.app.possessAgent(id, true);
      },
    });

    this.scenarioBar = h('div', { class: 'scenario-deck', role: 'group', ariaLabel: '探索剧本' });
    this.goalBanner = h('div', { class: 'field-dossier-bar' });
    this.stageSubtitle = h('p', { class: 'ws-sub' });

    this.layoutWealthBtn = h('button', {
      type: 'button',
      ariaPressed: 'true',
      text: '财富阶梯',
      onClick: () => {
        this.arena.setLayoutMode('wealth');
        this.syncStageButtons();
      },
    }) as HTMLButtonElement;

    this.layoutNetworkBtn = h('button', {
      type: 'button',
      ariaPressed: 'false',
      text: '关系星群',
      onClick: () => {
        this.arena.setLayoutMode('network');
        this.syncStageButtons();
      },
    }) as HTMLButtonElement;

    const layoutSegmented = h(
      'div',
      { class: 'segmented', role: 'group', ariaLabel: '画布排布方式' },
      [this.layoutWealthBtn, this.layoutNetworkBtn],
    );

    this.toggleEdgesBtn = h('button', {
      class: 'btn btn-sm btn-ghost',
      type: 'button',
      text: '连边 · 全部',
      onClick: () => {
        this.arena.setShowAllEdges(!this.arena.getShowAllEdges());
        this.syncStageButtons();
      },
    }) as HTMLButtonElement;

    this.decisionOverlay = h('section', {
      class: 'destiny-deck-wrap',
      hidden: true,
      role: 'region',
      ariaLabel: '化身命运抉择面板',
    });

    this.avatarBody = h('div', { class: 'avatar-console-body' });
    this.chronicleBody = h('div', { class: 'chronicle-body' });

    this.drawerHost = h('aside', { class: 'context-drawer', ariaLabel: '化身钻孔记录与卷宗' }, [
      h('section', { class: 'drawer-section' }, [this.avatarBody]),
      h('section', { class: 'drawer-section' }, [
        h('div', { class: 'drawer-section-head' }, [
          h('h3', { class: 'drawer-heading', text: '编年' }),
          h('span', { class: 'drawer-note', text: '阶层跨越 · 博弈 · 重连' }),
        ]),
        this.chronicleBody,
      ]),
      h('section', { class: 'drawer-section' }, [
        h('div', { class: 'drawer-section-head' }, [
          h('h3', { class: 'drawer-heading', text: '探索卷宗' }),
          h('span', { class: 'drawer-note', text: '未校准探索 · 点击即刻开局' }),
        ]),
        this.scenarioBar,
      ]),
    ]);

    this.toggleDrawerBtn = h(
      'button',
      {
        class: 'btn btn-sm btn-ghost',
        type: 'button',
        title: '展开或收起右侧钻孔记录栏',
        ariaExpanded: 'true',
        onClick: () => {
          this.drawerOpen = !this.drawerOpen;
          this.drawerHost.hidden = !this.drawerOpen;
          this.root.classList.toggle('is-drawer-collapsed', !this.drawerOpen);
          this.toggleDrawerBtn.setAttribute('aria-expanded', String(this.drawerOpen));
        },
      },
      [icon('sidebar', 13), h('span', { text: '钻孔栏' })],
    ) as HTMLButtonElement;

    const btnCycle = h(
      'button',
      {
        class: 'btn btn-sm btn-ghost',
        type: 'button',
        title: '按确定性顺序切换至下一位存活个体作为化身',
        onClick: () => this.app.cycleAvatar(),
      },
      [icon('refresh', 13), h('span', { text: '换人附身' })],
    );

    const btnFork = h(
      'button',
      {
        class: 'btn btn-sm',
        type: 'button',
        title: '克隆当前权威状态并对焦点个体施加 ΔValue=+0.0001 微扰，生成平行宇宙对照',
        onClick: () => this.app.forkFocusedAgent(0.0001),
      },
      [icon('fork', 13), h('span', { text: '微扰分叉' })],
    );

    const cfMenu = h('div', { class: 'popover-panel popover-down', hidden: true });
    const cfItems: readonly { label: string; run: () => void }[] = [
      { label: '微观微扰 (ΔV=+0.0001)', run: () => this.app.forkFocusedAgent(0.0001) },
      { label: '外生财富冲击 (+50%)', run: () => this.app.forkWealthShock(0.5) },
      { label: '外生财富冲击 (-50%)', run: () => this.app.forkWealthShock(-0.5) },
      { label: '同源制度对照 (切换 O 固定)', run: () => this.app.forkOpennessTwin() },
    ];
    cfMenu.replaceChildren(
      ...cfItems.map((item) =>
        h('button', {
          class: 'cmd-item',
          type: 'button',
          text: item.label,
          onClick: () => {
            cfMenu.hidden = true;
            item.run();
          },
        }),
      ),
    );
    const btnCounterfactual = h(
      'button',
      {
        class: 'btn btn-sm btn-ghost',
        type: 'button',
        ariaHaspopup: 'menu',
        ariaExpanded: 'false',
        title: '反事实干预实验（财富冲击 / 同源制度对照）',
        onClick: () => {
          cfMenu.hidden = !cfMenu.hidden;
          btnCounterfactual.setAttribute('aria-expanded', String(!cfMenu.hidden));
        },
      },
      [h('span', { text: '反事实' }), icon('chevron-down', 12)],
    );
    const cfWrap = h('div', { class: 'popover-wrap' }, [btnCounterfactual, cfMenu]);

    const legendPanel = h(
      'div',
      { class: 'popover-panel popover-down field-legend-pop', hidden: true },
      [
        h('div', { class: 'legend-pop-title', text: '地层剖面读图说明' }),
        h('ul', { class: 'legend-pop-list' }, [
          h('li', {}, [
            h('strong', { text: '横轴 / 纵轴：' }),
            h('span', {
              text: '横轴为对数财富 V，纵轴为五阶级地层（颜色 × 岩性 × 符号三通道编码）。',
            }),
          ]),
          h('li', {}, [
            h('strong', { text: '彩色虚线：' }),
            h('span', { text: '向上跨越门槛（跨越费 + 持有裕度 + 稀缺占用壁垒）。' }),
          ]),
          h('li', {}, [
            h('strong', { text: '节点编码：' }),
            h('span', {
              text: '外围细弧为剩余寿命比，琥珀虚圈为连续低于需求线预警，勘探橙环为当前化身。',
            }),
          ]),
          h('li', {}, [
            h('strong', { text: '画布交互：' }),
            h('span', { text: '单击个体检视档案，双击个体附身接管，点击左侧岩层标头高亮整层。' }),
          ]),
        ]),
      ],
    );
    const btnLegend = h(
      'button',
      {
        class: 'btn btn-sm btn-ghost',
        type: 'button',
        ariaHaspopup: 'dialog',
        ariaExpanded: 'false',
        title: '查看地层剖面读图说明',
        onClick: () => {
          legendPanel.hidden = !legendPanel.hidden;
          btnLegend.setAttribute('aria-expanded', String(!legendPanel.hidden));
        },
      },
      [icon('help-circle', 13), h('span', { text: '图例' })],
    );
    const legendWrap = h('div', { class: 'popover-wrap' }, [btnLegend, legendPanel]);

    const stagePanel = h('section', { class: 'field-stage-panel' }, [
      h('header', { class: 'ws-head' }, [
        h('div', { class: 'ws-title-block' }, [
          h('h2', { class: 'ws-title', text: '社会分层生态场' }),
          this.stageSubtitle,
        ]),
        h('div', { class: 'ws-tools' }, [
          layoutSegmented,
          this.toggleEdgesBtn,
          btnCycle,
          btnFork,
          cfWrap,
          legendWrap,
          this.toggleDrawerBtn,
        ]),
      ]),
      this.goalBanner,
      h('figure', { class: 'field-canvas-frame' }, [this.arena.root]),
      this.decisionOverlay,
    ]);

    this.root = h('div', { class: 'field-layout' }, [stagePanel, this.drawerHost]);

    this.renderScenarioCards();
    this.syncStageButtons();
  }

  toggleDrawer(): void {
    this.drawerOpen = !this.drawerOpen;
    this.drawerHost.hidden = !this.drawerOpen;
    this.root.classList.toggle('is-drawer-collapsed', !this.drawerOpen);
    this.toggleDrawerBtn.setAttribute('aria-expanded', String(this.drawerOpen));
  }

  setLayoutMode(mode: 'wealth' | 'network'): void {
    this.arena.setLayoutMode(mode);
    this.syncStageButtons();
  }

  getLayoutMode(): 'wealth' | 'network' {
    return this.arena.getLayoutMode();
  }

  private syncStageButtons(): void {
    const mode = this.arena.getLayoutMode();
    this.layoutWealthBtn.setAttribute('aria-pressed', String(mode === 'wealth'));
    this.layoutNetworkBtn.setAttribute('aria-pressed', String(mode === 'network'));
    this.toggleEdgesBtn.textContent = this.arena.getShowAllEdges()
      ? '连边 · 全部'
      : '连边 · 仅焦点';
  }

  private renderScenarioCards(): void {
    this.scenarioBar.replaceChildren(
      ...SANDBOX_SCENARIOS.map((scenario) => {
        const active = scenario.id === this.activeScenarioId;
        return h(
          'button',
          {
            class: `scenario-card ${active ? 'is-active' : ''}`.trim(),
            type: 'button',
            ariaPressed: String(active),
            onClick: () => this.launchScenario(scenario),
          },
          [
            h('span', { class: 'scenario-kind', text: scenario.badge }),
            h('strong', { class: 'scenario-title', text: scenario.title }),
            h('span', { class: 'scenario-sub', text: scenario.subtitle }),
          ],
        );
      }),
    );
  }

  launchScenario(scenario: SandboxScenario): void {
    this.activeScenarioId = scenario.id;
    this.lastTurn = null;
    this.submittedPromptKey = '';
    this.lastEpilogueKey = '';
    this.notableEventMap.clear();
    this.renderScenarioCards();
    this.app.launchSandboxScenario(scenario);
  }

  private captureNotableEvents(snapshot: ControllerSnapshot): void {
    if (
      snapshot.runId !== this.trackedRunId ||
      (snapshot.tick === 0 && (snapshot.status === 'ready' || snapshot.status === 'idle'))
    ) {
      this.trackedRunId = snapshot.runId;
      this.notableEventMap.clear();
    }
    for (const ev of snapshot.events) {
      if (
        ev.type === 'class_ascended' ||
        ev.type === 'class_descended' ||
        ev.type === 'competition_resolved' ||
        ev.type === 'agent_died'
      ) {
        const key = `${ev.tick}:${ev.seq}:${ev.type}`;
        if (!this.notableEventMap.has(key)) {
          this.notableEventMap.set(key, ev);
        }
      }
    }
    if (this.notableEventMap.size > 4000) {
      const oldest = this.notableEventMap.keys().next().value;
      if (oldest !== undefined) this.notableEventMap.delete(oldest);
    }
  }

  update(snapshot: ControllerSnapshot): void {
    this.captureNotableEvents(snapshot);
    const state = this.app.controller.getState();
    const activeScenario =
      this.activeScenarioId === null
        ? null
        : (SANDBOX_SCENARIOS.find((item) => item.id === this.activeScenarioId) ?? null);

    if (snapshot.tick === 0 && (snapshot.status === 'ready' || snapshot.status === 'idle')) {
      this.lastTurn = null;
      this.submittedPromptKey = '';
    }

    const avatarAgent =
      snapshot.avatarId !== null && state !== null
        ? state.society.agents.find((a) => a.id === snapshot.avatarId)
        : undefined;

    if (activeScenario === null && snapshot.tick === 0 && snapshot.status === 'ready') {
      const firstScenario = SANDBOX_SCENARIOS[0];
      this.goalBanner.replaceChildren(
        h('div', { class: 'dossier-goal-col quickstart-strip' }, [
          h('span', { class: 'dossier-goal-text', text: '快速开始：' }),
          firstScenario === undefined
            ? null
            : h(
                'button',
                {
                  class: 'btn btn-sm btn-primary',
                  type: 'button',
                  onClick: () => this.launchScenario(firstScenario),
                },
                [icon('play', 11), h('span', { text: '玩一局 · 寒门跃迁' })],
              ),
          h(
            'button',
            {
              class: 'btn btn-sm',
              type: 'button',
              title: '载入并运行 P6-15 已校准 D1 体制 I（位移守恒金字塔）代表配置',
              onClick: () => {
                this.activeScenarioId = null;
                this.app.selectPreset('regime1_pyramid');
                this.app.start('sandbox');
              },
            },
            [icon('layers', 11), h('span', { text: '运行 D1 体制 I' })],
          ),
          h('span', {
            class: 'muted',
            text: '或按 Space 直接推进当前配置 · 点左侧岩层标头可高亮整层',
          }),
        ]),
        h('div', { class: 'dossier-scalars mono' }, [
          h('span', { text: `O ${formatNumber(snapshot.latestStats?.openness, 3)}` }),
          h('span', { text: `G ${formatNumber(snapshot.latestStats?.gini, 3)}` }),
          h('span', { text: `S ${formatNumber(snapshot.latestStats?.segregation, 3)}` }),
        ]),
      );
    } else {
      const goalMessage =
        snapshot.status === 'completed'
          ? `探索已收口（Tick ${snapshot.tick}/${snapshot.totalTicks}）：可执行「微扰分叉」对照平行宇宙，或在右侧切换卷宗。`
          : activeScenario !== null
            ? activeScenario.challengeGoal
            : '自由观测中：单击节点检视个体档案，双击节点附身接管决策，点左侧岩层标头高亮整层。';

      const missionSteps = buildMissionProgress(
        snapshot,
        avatarAgent,
        this.app.importedBundle !== null,
      );

      this.goalBanner.replaceChildren(
        h('div', { class: 'dossier-goal-col' }, [
          h('span', { class: 'dossier-goal-text', text: goalMessage }),
          activeScenario !== null || snapshot.avatarInteractive
            ? h(
                'div',
                { class: 'mission-strip' },
                missionSteps.map((step) =>
                  h('span', { class: `mission-step ${step.done ? 'is-done' : ''}`.trim() }, [
                    icon(step.done ? 'check' : 'chevron-right', 11),
                    h('span', { text: step.label }),
                  ]),
                ),
              )
            : null,
        ]),
        h('div', { class: 'dossier-scalars mono' }, [
          h('span', { text: `O ${formatNumber(snapshot.latestStats?.openness, 3)}` }),
          h('span', { text: `G ${formatNumber(snapshot.latestStats?.gini, 3)}` }),
          h('span', { text: `S ${formatNumber(snapshot.latestStats?.segregation, 3)}` }),
        ]),
      );
    }

    const totalPop = state?.society.agents.length ?? snapshot.aliveCount;
    this.stageSubtitle.textContent =
      state === null
        ? '按 Space 运行当前配置，或在右侧「探索卷宗」一键开局'
        : `存活 ${snapshot.aliveCount} / ${totalPop} · 横轴为财富（对数），纵向为阶级地层 · 单击检视，双击附身`;

    this.arena.update(state, snapshot.events, {
      selectedAgentId: this.app.selectedAgentId,
      avatarId: snapshot.avatarId,
      theme: this.app.theme,
    });

    const prompt = snapshot.pendingAvatarPrompt;
    const promptKey = prompt === null ? '' : `${prompt.tick}:${prompt.agentId}`;
    const showEpilogue =
      prompt === null &&
      state !== null &&
      (snapshot.status === 'completed' ||
        (avatarAgent !== undefined && !avatarAgent.alive && snapshot.tick > 0));
    const epilogueKey = showEpilogue
      ? `${snapshot.runId}:${snapshot.tick}:${snapshot.status}:${avatarAgent?.id ?? ''}:${avatarAgent?.alive ?? ''}`
      : '';

    if (prompt !== null) {
      if (promptKey !== this.lastPromptKey) {
        this.lastPromptKey = promptKey;
        this.lastEpilogueKey = '';
        this.renderDecisionDeck(prompt);
        this.decisionOverlay.hidden = false;
      }
    } else if (showEpilogue) {
      this.lastPromptKey = '';
      if (epilogueKey !== this.lastEpilogueKey) {
        this.lastEpilogueKey = epilogueKey;
        this.renderEpilogueCard(snapshot, avatarAgent);
        this.decisionOverlay.hidden = false;
      }
    } else if (this.lastPromptKey !== '' || this.lastEpilogueKey !== '') {
      this.lastPromptKey = '';
      this.lastEpilogueKey = '';
      this.decisionOverlay.hidden = true;
      this.decisionOverlay.replaceChildren();
    }

    this.renderAvatarPanel(snapshot);
    this.renderChronicle(snapshot);
  }

  private submitChoice(prompt: AvatarDecisionPrompt, action: string): void {
    const key = `${prompt.tick}:${prompt.agentId}`;
    if (this.submittedPromptKey === key) return;
    this.submittedPromptKey = key;
    this.lastTurn = {
      tick: prompt.tick,
      agentId: prompt.agentId,
      action,
      valueBefore: prompt.value,
      classBefore: prompt.classIndex,
    };
    this.arena.setPreviewTarget(null, null);
    this.app.controller.submitAvatarAction(action);
  }

  private renderDecisionDeck(prompt: AvatarDecisionPrompt): void {
    const cards: HTMLElement[] = [];
    const currentState = this.app.controller.getState();
    const anatomy =
      currentState === null ? null : agentMechanismAnatomy(currentState, prompt.agentId);
    let nextShortcut = 1;
    const takeShortcut = (): number | null => {
      if (nextShortcut > 4) return null;
      const assigned = nextShortcut;
      nextShortcut += 1;
      return assigned;
    };

    // 1. 日常积累
    const accProb = prompt.advisorProbabilities['accumulate'] ?? 0;
    const dailyGainText =
      anatomy === null ? '稳健积累' : `+${formatNumber(anatomy.expectedDailyGain, 2)}`;
    const accKey = takeShortcut();
    cards.push(
      h(
        'button',
        {
          class: 'choice-card choice-accumulate',
          type: 'button',
          data: accKey === null ? {} : { choiceKey: String(accKey) },
          onClick: () => this.submitChoice(prompt, 'accumulate'),
        },
        [
          h('span', { class: 'choice-top' }, [
            accKey === null ? null : h('kbd', { text: String(accKey) }),
            h('span', { class: 'choice-title', text: '日常积累' }),
            h('span', { class: 'choice-meta mono', text: formatPercent(accProb, 0) }),
          ]),
          h('span', { class: 'choice-datum mono' }, [
            h('span', { text: dailyGainText }),
            anatomy === null ? null : h('small', { text: 'V / 日' }),
          ]),
          h('span', { class: 'choice-desc', text: '不改变阶层，按本层与邻里网络稳健积累' }),
        ],
      ),
    );

    // 2. 向上跨越（仅在可执行时分配快捷键，避免禁用卡占号导致按 2/3/4 错位）
    const canAscend = prompt.legal.actions.includes('ascend');
    const ascProb = prompt.advisorProbabilities['ascend'] ?? 0;
    if (canAscend) {
      const ascKey = takeShortcut();
      cards.push(
        h(
          'button',
          {
            class: 'choice-card choice-ascend',
            type: 'button',
            data: ascKey === null ? {} : { choiceKey: String(ascKey) },
            onClick: () => this.submitChoice(prompt, 'ascend'),
          },
          [
            h('span', { class: 'choice-top' }, [
              ascKey === null ? directionGlyph('up', 10) : h('kbd', { text: String(ascKey) }),
              h('span', { class: 'choice-title', text: `向上跨越 → C${prompt.classIndex + 1}` }),
              h('span', { class: 'choice-meta mono', text: formatPercent(ascProb, 0) }),
            ]),
            h('span', { class: 'choice-datum mono' }, [
              h('span', { text: formatNumber(prompt.legal.ascendCost, 1) }),
              h('small', { text: '跨越净额' }),
            ]),
            h('span', {
              class: 'choice-desc',
              text: '若开启位移准入，将与目标层在位者守擂对决',
            }),
          ],
        ),
      );
    } else if (prompt.legal.ascendCost !== null) {
      const reqTotal = anatomy?.ascendTotalRequired ?? prompt.legal.ascendCost;
      const gap = anatomy?.ascendGap ?? Math.max(0, reqTotal - prompt.value);
      const pct = Math.min(100, Math.max(0, (prompt.value / Math.max(1e-6, reqTotal)) * 100));
      cards.push(
        h(
          'div',
          {
            class: 'choice-card choice-disabled',
            ariaDisabled: 'true',
            title: '当前财富尚未满足跨越费用 + 持有裕度 + 占用壁垒门槛',
          },
          [
            h('span', { class: 'choice-top' }, [
              h('span', { class: 'choice-key-muted mono', text: '—' }),
              h('span', { class: 'choice-title', text: `向上跨越 → C${prompt.classIndex + 1}` }),
              h('span', { class: 'choice-meta', text: '门槛未达' }),
            ]),
            h('span', { class: 'choice-datum mono' }, [
              h('span', { text: formatNumber(reqTotal, 0) }),
              h('small', { text: `所需 · 尚缺 ${formatNumber(gap, 0)}` }),
            ]),
            h('span', { class: 'choice-meter' }, [h('i', { style: `width:${pct.toFixed(1)}%` })]),
          ],
        ),
      );
    }

    // 3. 主动降阶（如有资格）
    if (prompt.legal.actions.includes('descend')) {
      const descProb = prompt.advisorProbabilities['descend'] ?? 0;
      const descKey = takeShortcut();
      cards.push(
        h(
          'button',
          {
            class: 'choice-card choice-descend',
            type: 'button',
            data: descKey === null ? {} : { choiceKey: String(descKey) },
            onClick: () => this.submitChoice(prompt, 'descend'),
          },
          [
            h('span', { class: 'choice-top' }, [
              descKey === null ? directionGlyph('down', 10) : h('kbd', { text: String(descKey) }),
              h('span', { class: 'choice-title', text: `主动降阶 → C${prompt.classIndex - 1}` }),
              h('span', { class: 'choice-meta mono', text: formatPercent(descProb, 0) }),
            ]),
            h('span', { class: 'choice-datum mono' }, [
              h('span', { text: formatNumber(prompt.legal.descendCost, 1) }),
              h('small', { text: '止损费用' }),
            ]),
            h('span', { class: 'choice-desc', text: '退回低持有成本阶层并重置任期' }),
          ],
        ),
      );
    }

    // 4. 竞争候选（前 2–3 名直接展示在一行内，其余折叠在「更多竞争候选」）
    const maxVisible = Math.max(2, 4 - cards.length);
    const visibleTargets = prompt.targets.slice(0, maxVisible);
    const hiddenTargets = prompt.targets.slice(maxVisible);

    const makeCompeteCard = (
      target: (typeof prompt.targets)[number],
      shortcutNum: number | null,
    ): HTMLElement => {
      const key = `compete:${target.id}`;
      const prob = prompt.advisorProbabilities[key] ?? 0;
      const preview = previewCompetition(currentState, prompt.agentId, target.id);
      const diffLabel =
        target.classIndex > prompt.classIndex
          ? '跨层向上'
          : target.classIndex < prompt.classIndex
            ? '跨层向下'
            : '同层';
      const hoverCaption =
        preview === null
          ? `${target.id} · V ${formatNumber(target.value, 1)}`
          : `胜率 ${formatPercent(preview.pWin, 0)} · +${formatNumber(preview.winGain, 1)} / −${formatNumber(preview.loseLoss, 1)}`;
      const cardEl = h(
        'button',
        {
          class: 'choice-card choice-compete',
          type: 'button',
          data: shortcutNum === null ? {} : { choiceKey: String(shortcutNum) },
          onClick: () => this.submitChoice(prompt, key),
        },
        [
          h('span', { class: 'choice-top' }, [
            shortcutNum === null
              ? directionGlyph('both', 11)
              : h('kbd', { text: String(shortcutNum) }),
            h('span', { class: 'choice-title', text: `竞争 ${target.id}` }),
            h('span', { class: 'choice-meta', text: diffLabel }),
          ]),
          preview === null
            ? h('span', { class: 'choice-datum mono' }, [
                h('span', { text: formatPercent(prob, 0) }),
                h('small', { text: `对手 V ${formatNumber(target.value, 1)}` }),
              ])
            : h('span', { class: 'choice-datum mono' }, [
                h('span', { text: formatPercent(preview.pWin, 0) }),
                h('small', {
                  text: `胜率 · +${formatNumber(preview.winGain, 1)} / −${formatNumber(preview.loseLoss, 1)}`,
                }),
              ]),
          h('span', {
            class: 'choice-desc',
            text: `${classStratumLabel(target.classIndex)}${target.isNeighbor ? ' · 邻居' : ' · 全局'}`,
          }),
        ],
      );
      cardEl.addEventListener('mouseenter', () =>
        this.arena.setPreviewTarget(target.id, hoverCaption),
      );
      cardEl.addEventListener('mouseleave', () => this.arena.setPreviewTarget(null, null));
      return cardEl;
    };

    for (const target of visibleTargets) {
      cards.push(makeCompeteCard(target, takeShortcut()));
    }

    const extraHost = h(
      'div',
      { class: 'choice-grid choice-grid-extra', hidden: true },
      hiddenTargets.map((target) => makeCompeteCard(target, null)),
    );
    const moreBtn =
      hiddenTargets.length === 0
        ? null
        : h('button', {
            class: 'btn btn-sm btn-ghost',
            type: 'button',
            text: `更多候选 (+${hiddenTargets.length})`,
            onClick: () => {
              extraHost.hidden = !extraHost.hidden;
              moreBtn!.textContent = extraHost.hidden
                ? `更多候选 (+${hiddenTargets.length})`
                : '收起候选';
            },
          });

    const recapText = buildLastTurnRecap(this.lastTurn, prompt, [...this.notableEventMap.values()]);
    const recapBanner =
      recapText === null
        ? []
        : [
            h('div', { class: 'turn-recap-strip mono' }, [
              icon('activity', 12),
              h('span', { text: recapText }),
            ]),
          ];

    this.decisionOverlay.replaceChildren(
      ...recapBanner,
      h('header', { class: 'destiny-header' }, [
        h('div', { class: 'destiny-lead' }, [
          h('h3', { class: 'destiny-title' }, [
            h('span', { text: '轮到你出牌' }),
            h('span', { class: 'mono destiny-tick', text: `t ${prompt.tick.toLocaleString()}` }),
          ]),
          h('p', {
            class: 'destiny-sub',
            text: `化身 ${prompt.agentId} 处于 ${classStratumLabel(prompt.classIndex)} · 财富 ${formatNumber(prompt.value, 1)} / 需求线 ${formatNumber(prompt.need, 1)}`,
          }),
        ]),
        h('div', { class: 'actions-row' }, [
          moreBtn,
          h('button', {
            class: 'btn btn-sm btn-ghost',
            type: 'button',
            text: '交给 AI 托管',
            onClick: () => {
              this.arena.setPreviewTarget(null, null);
              this.app.controller.setAvatar(prompt.agentId, false);
            },
          }),
        ]),
      ]),
      h('div', { class: 'choice-grid' }, cards),
      extraHost,
    );
  }

  private renderEpilogueCard(
    snapshot: ControllerSnapshot,
    avatarAgent:
      | {
          readonly id: string;
          readonly alive: boolean;
          readonly classIndex: number;
          readonly maxClassIndex: number;
          readonly value: number;
        }
      | undefined,
  ): void {
    const aid = avatarAgent?.id ?? snapshot.avatarId;
    let ascents = 0;
    let descents = 0;
    let duelWins = 0;
    let duelLosses = 0;
    if (aid !== null) {
      for (const ev of this.notableEventMap.values()) {
        if (ev.type === 'class_ascended' && ev.agentId === aid) ascents += 1;
        else if (ev.type === 'class_descended' && ev.agentId === aid) descents += 1;
        else if (
          ev.type === 'competition_resolved' &&
          (ev.initiatorId === aid || ev.targetId === aid)
        ) {
          const won =
            (ev.winner === 'initiator' && ev.initiatorId === aid) ||
            (ev.winner === 'target' && ev.targetId === aid);
          if (won) duelWins += 1;
          else duelLosses += 1;
        }
      }
    }

    const activeScenario =
      this.activeScenarioId === null
        ? null
        : (SANDBOX_SCENARIOS.find((s) => s.id === this.activeScenarioId) ?? null);
    const title =
      avatarAgent !== undefined && !avatarAgent.alive
        ? `化身 ${avatarAgent.id} 已寿元耗尽`
        : `单场演进收口 · Tick ${snapshot.tick.toLocaleString()} / ${snapshot.totalTicks.toLocaleString()}`;
    const recentParts: string[] = [];
    if (ascents > 0 || descents > 0) {
      recentParts.push(`跨越 ${ascents} 次 / 跌落 ${descents} 次`);
    }
    if (duelWins > 0 || duelLosses > 0) {
      recentParts.push(`博弈 ${duelWins} 胜 ${duelLosses} 负`);
    }
    const recentTail =
      recentParts.length > 0
        ? recentParts.join(' · ')
        : `全社会存活 ${snapshot.aliveCount} 人 · G ${formatNumber(snapshot.latestStats?.gini, 3)} · O ${formatNumber(snapshot.latestStats?.openness, 3)}`;
    const summaryLine =
      avatarAgent === undefined
        ? `终局存活 ${snapshot.aliveCount} 人 · Gini ${formatNumber(snapshot.latestStats?.gini, 3)} · 开放度 O ${formatNumber(snapshot.latestStats?.openness, 3)}（单次探索复盘，不作统计验收）。`
        : `终局 ${classStratumLabel(avatarAgent.classIndex)}（历史最高 C${avatarAgent.maxClassIndex}）· 财富 ${formatNumber(avatarAgent.value, 1)} · ${recentTail}。`;

    this.decisionOverlay.replaceChildren(
      h('div', { class: 'epilogue-card' }, [
        h('div', { class: 'epilogue-head' }, [
          h('div', {}, [
            h('strong', { class: 'epilogue-title', text: title }),
            h('p', { class: 'epilogue-sub mono', text: summaryLine }),
          ]),
          h('div', { class: 'actions-row' }, [
            h(
              'button',
              {
                class: 'btn btn-sm btn-primary',
                type: 'button',
                onClick: () => {
                  if (activeScenario !== null) {
                    this.launchScenario(activeScenario);
                  } else {
                    this.app.start('sandbox');
                  }
                },
              },
              [
                icon('rotate-ccw', 12),
                h('span', { text: activeScenario ? '再玩一局' : '重新运行' }),
              ],
            ),
            h(
              'button',
              {
                class: 'btn btn-sm',
                type: 'button',
                onClick: () => this.app.forkFocusedAgent(0.0001),
              },
              [icon('fork', 12), h('span', { text: '微扰分叉对照' })],
            ),
            h(
              'button',
              {
                class: 'btn btn-sm btn-ghost',
                type: 'button',
                onClick: () => this.app.setTab('overview'),
              },
              [icon('activity', 12), h('span', { text: '查看宏观全貌' })],
            ),
          ]),
        ]),
      ]),
    );
  }

  private renderAvatarPanel(snapshot: ControllerSnapshot): void {
    const state = this.app.controller.getState();
    if (state === null) {
      this.avatarBody.replaceChildren(
        h('p', { class: 'core-kicker', text: '化身钻孔记录' }),
        h('p', {
          class: 'muted',
          style: 'font-size:13px;margin:8px 0 12px',
          text: '世界尚未初始化。按 Space 运行当前配置，或选择下方卷宗直接开局。',
        }),
        h('button', {
          class: 'btn btn-primary btn-sm',
          type: 'button',
          text: '开启寒门跃迁剧本',
          onClick: () => {
            const first = SANDBOX_SCENARIOS[0];
            if (first !== undefined) this.launchScenario(first);
          },
        }),
      );
      return;
    }

    const focusId =
      this.app.selectedAgentId ??
      snapshot.avatarId ??
      state.society.agents.find((a) => a.alive)?.id ??
      state.society.agents[0]?.id ??
      null;
    const detail = focusId === null ? null : agentDetail(state, focusId);
    if (detail === null) {
      this.avatarBody.replaceChildren(h('p', { class: 'muted', text: '暂无可检视个体。' }));
      return;
    }

    const isAvatar = snapshot.avatarId === detail.id;
    const limit = state.config.need.belowNeedLimit;
    const dangerPct = Math.min(
      100,
      Math.round((detail.belowNeedStreak / Math.max(1, limit)) * 100),
    );
    const anatomy = agentMechanismAnatomy(state, detail.id);
    const lifePts = agentLifeTimeline(snapshot.events, detail.id, detail.classIndex);

    this.avatarBody.replaceChildren(
      h('div', { class: 'core-head' }, [
        h('div', { class: 'core-top-row' }, [
          h('span', { class: 'core-kicker', text: isAvatar ? '化身钻孔记录' : '焦点个体钻孔记录' }),
          isAvatar
            ? h('button', {
                class: `btn btn-sm ${snapshot.avatarInteractive ? 'btn-primary' : ''}`.trim(),
                type: 'button',
                text: snapshot.avatarInteractive ? '手动出牌中' : '切换手动出牌',
                onClick: () =>
                  this.app.controller.setAvatar(detail.id as AgentId, !snapshot.avatarInteractive),
              })
            : h('button', {
                class: 'btn btn-sm',
                type: 'button',
                disabled: !detail.alive,
                text: '化身此人',
                onClick: () => this.app.possessAgent(detail.id as AgentId, true),
              }),
        ]),
        h('div', { class: 'core-id-row' }, [
          h('strong', { class: 'core-id mono', text: detail.id }),
          h('span', { class: 'core-stratum-tag', data: { c: String(detail.classIndex) } }, [
            classGlyph(detail.classIndex, 12),
            h('span', { text: classStratumLabel(detail.classIndex) }),
          ]),
        ]),
        h('p', {
          class: 'core-sub',
          text: `${detail.alive ? '存活' : '已故'} · 约 ${detail.derivedAgeYears.toFixed(1)} 岁 · 最高曾达 C${detail.maxClassIndex}`,
        }),
      ]),
      renderDrillCoreStrip(lifePts, Math.max(1, snapshot.tick), detail.classIndex, {
        compact: true,
      }),
      h('dl', { class: 'detail-list' }, [
        h('dt', { text: '财富 / 需求线' }),
        h('dd', {}, [
          h('span', { text: formatNumber(detail.value, 1) }),
          h('span', { class: 'muted', text: ` / ${formatNumber(detail.need, 1)}` }),
        ]),
        h('dt', { text: '需求覆盖' }),
        h('dd', { text: detail.needRatio === null ? '—' : formatPercent(detail.needRatio, 1) }),
        h('dt', { text: '天赋 ge · 努力 hard' }),
        h('dd', {
          text: `${formatNumber(detail.ge, 2)} · ${formatNumber(detail.hard, 2)}`,
        }),
        h('dt', { text: '剩余寿命' }),
        h('dd', { text: `${Math.round(detail.remainingLife).toLocaleString()} d` }),
        h('dt', { text: '邻居 · 中位财富' }),
        h('dd', {
          text: `${detail.ties} · ${formatNumber(detail.neighborMedianValue, 1)}`,
        }),
      ]),
      h('div', { class: 'streak-meter' }, [
        h('div', { class: 'streak-head' }, [
          h('span', { class: 'muted', text: '低于阈值连续' }),
          h('span', { class: 'mono', text: `${detail.belowNeedStreak} / ${limit} 日` }),
        ]),
        h('div', { class: 'hair-track' }, [
          h('div', {
            class: 'hair-fill',
            style: `width:${dangerPct}%;background:${dangerPct > 50 ? 'var(--now)' : 'var(--ink-2)'}`,
          }),
        ]),
      ]),
      ...(anatomy === null
        ? []
        : [renderAccumulationAnatomy(anatomy), renderAscentWaterfall(anatomy)]),
      h('div', { class: 'actions-row', style: 'margin-top:10px' }, [
        h(
          'button',
          {
            class: 'btn btn-sm',
            type: 'button',
            onClick: () => {
              this.app.selectedAgentId = detail.id;
              this.app.setTab('inspector');
            },
          },
          [icon('search', 12), h('span', { text: '检查器档案' })],
        ),
        h(
          'button',
          {
            class: 'btn btn-sm btn-ghost',
            type: 'button',
            disabled: snapshot.status !== 'ready' && snapshot.status !== 'paused',
            onClick: () => void this.app.controller.stepDecisionCycle(),
          },
          [icon('fast-forward', 12), h('span', { text: '下一决策日' })],
        ),
      ]),
    );
  }

  private renderChronicle(snapshot: ControllerSnapshot): void {
    const notable = snapshot.events.filter(
      (ev) =>
        ev.type === 'class_ascended' ||
        ev.type === 'class_descended' ||
        ev.type === 'competition_resolved' ||
        ev.type === 'agent_died' ||
        ev.type === 'network_rewired',
    );
    if (notable.length === 0) {
      const recent = eventViews(snapshot.events, 6);
      if (recent.length === 0) {
        this.chronicleBody.replaceChildren(
          h('p', {
            class: 'muted',
            style: 'font-size:12px;margin:0',
            text: '尚未发生阶层跨越或博弈事件，推进后实时记录。',
          }),
        );
        return;
      }
    }

    const list = h('ol', { class: 'chronicle-list' });
    const slice = notable.slice(-14).reverse();
    for (const ev of slice) {
      let tagText: string = ev.type;
      let glyphNode: SVGSVGElement | null = null;
      let desc = '';
      let actorId: string | null = null;

      if (ev.type === 'class_ascended') {
        glyphNode = directionGlyph('up', 9);
        tagText = `跨越至 C${ev.to}`;
        actorId = ev.agentId;
        desc = `${ev.agentId} · 付 ${formatNumber(ev.cost, 0)}`;
      } else if (ev.type === 'class_descended') {
        glyphNode = directionGlyph('down', 9);
        tagText = `跌落至 C${ev.to}`;
        actorId = ev.agentId;
        desc = `${ev.agentId} · ${ev.reason === 'passive' ? '被动' : '主动'}`;
      } else if (ev.type === 'competition_resolved') {
        glyphNode = directionGlyph('both', 9);
        tagText = '竞争博弈';
        actorId = ev.initiatorId;
        const winId = ev.winner === 'initiator' ? ev.initiatorId : ev.targetId;
        desc = `${winId} 胜 (+${formatNumber(ev.gain, 1)})`;
      } else if (ev.type === 'network_rewired') {
        glyphNode = icon('refresh', 10);
        tagText = '关系重连';
        actorId = ev.agentId;
        desc = ev.restored
          ? `${ev.agentId} 维持原边`
          : `${ev.agentId} → ${ev.addedNeighbor ?? '—'}`;
      } else if (ev.type === 'agent_died') {
        glyphNode = icon('x', 10);
        tagText = '个体离世';
        actorId = ev.agentId;
        desc = `${ev.agentId} 寿元耗尽`;
      }

      list.append(
        h(
          'li',
          {
            class: 'chronicle-item',
            style: actorId !== null ? 'cursor:pointer' : '',
            onClick: () => {
              if (actorId !== null) this.app.selectAgent(actorId);
            },
          },
          [
            h('span', { class: 'mono muted chronicle-tick', text: String(ev.tick) }),
            h('span', { class: 'chronicle-tag' }, [glyphNode, h('span', { text: tagText })]),
            h('span', { class: 'chronicle-desc', text: desc }),
          ],
        ),
      );
    }
    this.chronicleBody.replaceChildren(list);
  }
}

function buildLastTurnRecap(
  lastTurn: {
    readonly tick: number;
    readonly agentId: string;
    readonly action: string;
    readonly valueBefore: number;
    readonly classBefore: number;
  } | null,
  prompt: AvatarDecisionPrompt,
  notableEvents: readonly TickEvent[],
): string | null {
  if (lastTurn === null || lastTurn.agentId !== prompt.agentId || prompt.tick <= lastTurn.tick) {
    return null;
  }
  const deltaV = prompt.value - lastTurn.valueBefore;
  const deltaStr = `${deltaV >= 0 ? '+' : '−'}${formatNumber(Math.abs(deltaV), 1)} V`;
  const turnEvents = notableEvents.filter(
    (ev) => ev.tick >= lastTurn.tick && ev.tick < prompt.tick,
  );

  const ascended = turnEvents.find(
    (ev) => ev.type === 'class_ascended' && ev.agentId === prompt.agentId,
  );
  if (ascended !== undefined && ascended.type === 'class_ascended') {
    return `上回合（t${lastTurn.tick}）：成功跃升至 ${classStratumLabel(ascended.to)} · 付费 ${formatNumber(ascended.cost, 0)} V · 本周期净变动 ${deltaStr}`;
  }

  const descended = turnEvents.find(
    (ev) => ev.type === 'class_descended' && ev.agentId === prompt.agentId,
  );
  if (descended !== undefined && descended.type === 'class_descended') {
    const causeText = descended.reason === 'passive' ? '连续低于需求线被动跌落' : '主动降阶';
    return `上回合（t${lastTurn.tick}）：${causeText}至 ${classStratumLabel(descended.to)} · 本周期净变动 ${deltaStr}`;
  }

  const duel = turnEvents.find(
    (ev) =>
      ev.type === 'competition_resolved' &&
      (ev.initiatorId === prompt.agentId || ev.targetId === prompt.agentId),
  );
  if (duel !== undefined && duel.type === 'competition_resolved') {
    const isInit = duel.initiatorId === prompt.agentId;
    const foe = isInit ? duel.targetId : duel.initiatorId;
    const won = (duel.winner === 'initiator' && isInit) || (duel.winner === 'target' && !isInit);
    return won
      ? `上回合（t${lastTurn.tick}）：与 ${foe} 博弈胜出（净得 +${formatNumber(duel.gain, 1)} V）· 本周期净变动 ${deltaStr}`
      : `上回合（t${lastTurn.tick}）：与 ${foe} 博弈落败（损失 −${formatNumber(duel.loss, 1)} V）· 本周期净变动 ${deltaStr}`;
  }

  if (lastTurn.action === 'accumulate') {
    return `上回合（t${lastTurn.tick}）：稳健积累 · 本周期净变动 ${deltaStr} · 当前财富 ${formatNumber(prompt.value, 1)} V`;
  }
  return `上回合（t${lastTurn.tick}）：执行 ${lastTurn.action} · 本周期净变动 ${deltaStr}`;
}

function buildMissionProgress(
  snapshot: ControllerSnapshot,
  avatarAgent: { readonly classIndex: number; readonly maxClassIndex: number } | undefined,
  hasBaseline: boolean,
): readonly { readonly label: string; readonly done: boolean }[] {
  return [
    { label: '推进演化 (t≥10)', done: snapshot.tick >= 10 },
    {
      label: '突破初始阶层',
      done:
        avatarAgent !== undefined && avatarAgent.maxClassIndex > avatarAgent.classIndex
          ? true
          : snapshot.events.some((e) => e.type === 'class_ascended'),
    },
    { label: '创建反事实对照', done: snapshot.forkProvenance !== null || hasBaseline },
  ];
}

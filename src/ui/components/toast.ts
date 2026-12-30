import { h } from '../dom.js';
import { icon, type IconName } from './icon.js';

export type ToastTone = 'info' | 'ok' | 'warn' | 'danger';

export interface ToastAction {
  readonly label: string;
  readonly onClick: () => void;
}

export interface ToastItem {
  readonly id: number;
  readonly message: string;
  readonly tone: ToastTone;
  readonly action?: ToastAction;
}

const TONE_ICON: Record<ToastTone, IconName> = {
  info: 'info',
  ok: 'check',
  warn: 'alert-triangle',
  danger: 'alert-triangle',
};

interface ToastTimerState {
  timer: ReturnType<typeof setTimeout> | null;
  startedAt: number;
  remainingMs: number;
}

export class ToastStack {
  readonly el: HTMLElement;
  private items: ToastItem[] = [];
  private readonly timers = new Map<number, ToastTimerState>();
  private nextId = 1;

  constructor() {
    this.el = h('div', {
      class: 'toast-stack',
      role: 'region',
      ariaLabel: '通知',
      ariaLive: 'polite',
    });
  }

  push(message: string, tone: ToastTone = 'info', durationMs = 4500, action?: ToastAction): number {
    const id = this.nextId;
    this.nextId += 1;
    const entry: ToastItem =
      action === undefined ? { id, message, tone } : { id, message, tone, action };
    // 若超出上限 4 条，顺便清理被挤出通知的定时器
    if (this.items.length >= 4) {
      const evicted = this.items.slice(0, this.items.length - 3);
      for (const old of evicted) this.clearTimer(old.id);
    }
    this.items = [...this.items.slice(-3), entry];
    this.render();
    if (durationMs > 0 && typeof setTimeout === 'function') {
      this.startTimer(id, durationMs);
    }
    return id;
  }

  dismiss(id: number): void {
    this.clearTimer(id);
    const next = this.items.filter((item) => item.id !== id);
    if (next.length === this.items.length) return;
    this.items = next;
    this.render();
  }

  private startTimer(id: number, delayMs: number): void {
    this.clearTimer(id);
    const remainingMs = Math.max(300, delayMs);
    const state: ToastTimerState = {
      timer: setTimeout(() => this.dismiss(id), remainingMs),
      startedAt: Date.now(),
      remainingMs,
    };
    this.timers.set(id, state);
  }

  private pauseTimer(id: number): void {
    const state = this.timers.get(id);
    if (state === undefined || state.timer === null) return;
    clearTimeout(state.timer);
    const elapsed = Math.max(0, Date.now() - state.startedAt);
    state.timer = null;
    state.remainingMs = Math.max(800, state.remainingMs - elapsed);
  }

  private resumeTimer(id: number): void {
    const state = this.timers.get(id);
    if (state === undefined || state.timer !== null) return;
    state.startedAt = Date.now();
    state.timer = setTimeout(() => this.dismiss(id), state.remainingMs);
  }

  private clearTimer(id: number): void {
    const state = this.timers.get(id);
    if (state !== undefined) {
      if (state.timer !== null) clearTimeout(state.timer);
      this.timers.delete(id);
    }
  }

  private render(): void {
    this.el.replaceChildren(
      ...this.items.map((item) => {
        const closeBtn = h('button', {
          class: 'btn btn-ghost btn-sm btn-icon',
          type: 'button',
          ariaLabel: '关闭通知',
          onClick: () => this.dismiss(item.id),
        });
        closeBtn.append(icon('x', 12));
        const actionBtn =
          item.action === undefined
            ? null
            : h('button', {
                class: 'btn btn-sm toast-action-btn',
                type: 'button',
                text: item.action.label,
                onClick: () => {
                  const fn = item.action!.onClick;
                  this.dismiss(item.id);
                  fn();
                },
              });
        const cardEl = h('div', { class: 'toast', data: { tone: item.tone } }, [
          h('div', { class: 'toast-lead' }, [
            h('span', { class: 'toast-tone-icon' }, [icon(TONE_ICON[item.tone], 13)]),
            h('div', { class: 'toast-body' }, [h('span', { text: item.message }), actionBtn]),
          ]),
          closeBtn,
        ]);
        cardEl.addEventListener('mouseenter', () => this.pauseTimer(item.id));
        cardEl.addEventListener('mouseleave', () => this.resumeTimer(item.id));
        cardEl.addEventListener('focusin', () => this.pauseTimer(item.id));
        cardEl.addEventListener('focusout', () => this.resumeTimer(item.id));
        return cardEl;
      }),
    );
  }
}

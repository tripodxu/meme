import { h } from '../dom.js';

export interface ConfirmDialogOptions {
  readonly title: string;
  readonly message: string;
  readonly confirmLabel?: string;
  readonly cancelLabel?: string;
  readonly danger?: boolean;
}

function trapModalTab(container: HTMLElement, event: KeyboardEvent): void {
  if (event.key !== 'Tab') return;
  const focusables = [
    ...container.querySelectorAll<HTMLElement>(
      'button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])',
    ),
  ];
  if (focusables.length === 0) return;
  const first = focusables[0]!;
  const last = focusables[focusables.length - 1]!;
  const active = document.activeElement;
  if (event.shiftKey) {
    if (active === first || !container.contains(active)) {
      event.preventDefault();
      last.focus();
    }
  } else if (active === last || !container.contains(active)) {
    event.preventDefault();
    first.focus();
  }
}

export function confirmDialog(options: ConfirmDialogOptions): Promise<boolean> {
  return new Promise((resolve) => {
    const previousFocus = document.activeElement as HTMLElement | null;
    let settled = false;

    const finish = (result: boolean): void => {
      if (settled) return;
      settled = true;
      window.removeEventListener('keydown', onKeyDown);
      backdrop.remove();
      previousFocus?.focus?.();
      resolve(result);
    };

    const cancelBtn = h('button', {
      class: 'btn',
      type: 'button',
      text: options.cancelLabel ?? '取消',
      onClick: () => finish(false),
    }) as HTMLButtonElement;

    const confirmBtn = h('button', {
      class: `btn ${options.danger ? 'btn-danger' : 'btn-primary'}`.trim(),
      type: 'button',
      text: options.confirmLabel ?? '确认',
      onClick: () => finish(true),
    }) as HTMLButtonElement;

    const panel = h('div', { class: 'dialog-panel' }, [
      h('h3', { class: 'dialog-title', text: options.title }),
      h('p', { class: 'dialog-body', text: options.message }),
      h('div', { class: 'dialog-actions' }, [cancelBtn, confirmBtn]),
    ]);

    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault();
        finish(false);
        return;
      }
      trapModalTab(panel, event);
    };

    const backdrop = h(
      'div',
      {
        class: 'dialog-backdrop',
        role: 'dialog',
        ariaLabel: options.title,
        onClick: (event) => {
          if (event.target === backdrop) finish(false);
        },
      },
      [panel],
    );
    backdrop.setAttribute('aria-modal', 'true');

    window.addEventListener('keydown', onKeyDown);
    document.body.append(backdrop);
    cancelBtn.focus();
  });
}

export interface ShortcutRow {
  readonly keys: readonly string[];
  readonly label: string;
}

/** 打开可随时按 Esc 关闭、带焦点锁定的键盘快捷键速查表（`?` 触发）。 */
export function showShortcutsDialog(rows: readonly ShortcutRow[]): void {
  if (document.querySelector('.shortcuts-dialog-backdrop') !== null) return;
  const previousFocus = document.activeElement as HTMLElement | null;

  const close = (): void => {
    window.removeEventListener('keydown', onKeyDown);
    backdrop.remove();
    previousFocus?.focus?.();
  };

  const closeBtn = h('button', {
    class: 'btn btn-primary btn-sm',
    type: 'button',
    text: '关闭 (Esc)',
    onClick: close,
  }) as HTMLButtonElement;

  const list = h(
    'dl',
    { class: 'shortcuts-grid' },
    rows.flatMap((row) => [
      h(
        'dt',
        { class: 'shortcuts-keys' },
        row.keys.map((k) => h('kbd', { text: k })),
      ),
      h('dd', { class: 'shortcuts-label', text: row.label }),
    ]),
  );

  const panel = h('div', { class: 'dialog-panel' }, [
    h('h3', { class: 'dialog-title', text: '地层观测台 · 键盘快捷键' }),
    list,
    h('div', { class: 'dialog-actions' }, [closeBtn]),
  ]);

  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.key === 'Escape' || event.key === '?') {
      event.preventDefault();
      close();
      return;
    }
    trapModalTab(panel, event);
  };

  const backdrop = h(
    'div',
    {
      class: 'dialog-backdrop shortcuts-dialog-backdrop',
      role: 'dialog',
      ariaLabel: '键盘快捷键一览',
      onClick: (event) => {
        if (event.target === backdrop) close();
      },
    },
    [panel],
  );
  backdrop.setAttribute('aria-modal', 'true');

  window.addEventListener('keydown', onKeyDown);
  document.body.append(backdrop);
  closeBtn.focus();
}

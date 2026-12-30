import { h, type Child } from '../dom.js';
import { createSharedLithologySvg } from '../strata/lithology.js';
import { icon } from './icon.js';

export interface ChartFrameOptions {
  readonly subtitle?: string;
  readonly windowLabel?: string;
  readonly definition?: string;
  readonly actions?: readonly Child[];
  readonly class?: string;
  readonly lead?: boolean;
  readonly exportable?: boolean;
}

/**
 * 将卡片内首个主图表 SVG 序列化为自包含静态 SVG（解析当前主题 CSS 变量并内嵌岩性 <defs>），
 * 方便研究者直接用于论文、报告或矢量编辑工具。
 */
export function serializeStandaloneSvg(svg: SVGSVGElement): string {
  const clone = svg.cloneNode(true) as SVGSVGElement;
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');

  const computed =
    typeof getComputedStyle === 'function' ? getComputedStyle(document.documentElement) : null;
  const resolveVar = (raw: string): string => {
    if (computed === null) return raw;
    return raw.replace(/var\((--[a-z0-9-]+)\)/gi, (_m, name: string) => {
      const val = computed.getPropertyValue(name).trim();
      return val !== '' ? val : _m;
    });
  };

  // 内嵌共享岩性纹理定义，确保独立打开 SVG 时五地层纹理完整显示
  const sharedDefs = createSharedLithologySvg().querySelector('defs');
  if (sharedDefs !== null) {
    clone.prepend(sharedDefs);
  }

  // 解析背景与字体样式，避免脱离页面样式表后文字或底色丢失
  const surface = resolveVar('var(--surface)');
  const fontUi = resolveVar('var(--font-ui)');
  const fontData = resolveVar('var(--font-data)');
  const ink1 = resolveVar('var(--ink-1)');
  const ink2 = resolveVar('var(--ink-2)');
  const ink3 = resolveVar('var(--ink-3)');
  const rule = resolveVar('var(--rule)');
  const styleEl = document.createElementNS('http://www.w3.org/2000/svg', 'style');
  styleEl.textContent = [
    `.chart-grid line { stroke: ${rule}; stroke-width: 1; }`,
    `.chart-axis-line { stroke: ${ink1}; stroke-width: 1; }`,
    `.chart-axis { fill: ${ink3}; font-size: 10px; font-family: ${fontData}; }`,
    `.chart-label { fill: ${ink2}; font-size: 10.5px; font-weight: 600; font-family: ${fontUi}; }`,
    `.chart-direct-label { font-size: 10px; font-weight: 600; font-family: ${fontData}; }`,
  ].join('\n');
  clone.prepend(styleEl);

  const vb = (clone.getAttribute('viewBox') ?? '0 0 480 200').split(/\s+/);
  const bgRect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
  bgRect.setAttribute('x', vb[0] ?? '0');
  bgRect.setAttribute('y', vb[1] ?? '0');
  bgRect.setAttribute('width', vb[2] ?? '480');
  bgRect.setAttribute('height', vb[3] ?? '200');
  bgRect.setAttribute('fill', surface);
  clone.insertBefore(bgRect, styleEl.nextSibling);

  // 递归展开所有属性与内联样式中的 var(--token)
  const walk = (node: Element): void => {
    for (const attr of [...node.attributes]) {
      if (attr.value.includes('var(--')) {
        node.setAttribute(attr.name, resolveVar(attr.value));
      }
    }
    for (const child of [...node.children]) {
      walk(child);
    }
  };
  walk(clone);

  return `<?xml version="1.0" encoding="UTF-8"?>\n${clone.outerHTML}`;
}

function downloadChartSvg(bodyEl: HTMLElement, title: string): void {
  const svg = bodyEl.querySelector<SVGSVGElement>('svg.chart:not(.chart-empty)');
  if (svg === null) return;
  const serialized = serializeStandaloneSvg(svg);
  const blob = new Blob([serialized], { type: 'image/svg+xml;charset=utf-8' });
  const slug = title
    .replace(/[^\p{L}\p{N}-]+/gu, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase();
  const anchor = h('a', {
    href: URL.createObjectURL(blob),
    download: `stratify-${slug || 'chart'}.svg`,
  });
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(anchor.href), 1000);
}

export function chartFrame(
  title: string,
  body: readonly Child[],
  options: ChartFrameOptions = {},
): HTMLElement {
  let defBox: HTMLElement | null = null;
  let defOpen = false;

  const defBtn =
    options.definition === undefined
      ? null
      : h(
          'button',
          {
            class: 'btn btn-ghost btn-sm btn-icon',
            type: 'button',
            title: '查看指标定义与口径',
            ariaLabel: `查看 ${title} 定义`,
            ariaExpanded: 'false',
            onClick: () => {
              defOpen = !defOpen;
              defBtn?.setAttribute('aria-expanded', String(defOpen));
              if (defBox !== null) defBox.hidden = !defOpen;
            },
          },
          [icon('help-circle', 13)],
        );

  if (options.definition !== undefined) {
    defBox = h('div', { class: 'chart-frame-def', hidden: true, text: options.definition });
  }

  const cardBody = h('div', { class: 'card-body' }, [...body, defBox]);
  const hasExportableSvg =
    options.exportable !== false && cardBody.querySelector('svg.chart:not(.chart-empty)') !== null;
  const exportBtn = !hasExportableSvg
    ? null
    : h(
        'button',
        {
          class: 'btn btn-ghost btn-sm btn-icon',
          type: 'button',
          title: '导出独立矢量图 (.svg，内嵌当前主题配色与岩性纹理)',
          ariaLabel: `导出 ${title} SVG`,
          onClick: () => downloadChartSvg(cardBody, title),
        },
        [icon('download', 13)],
      );

  const cls = `card ${options.lead ? 'card-lead' : ''} ${options.class ?? ''}`.trim();

  return h('section', { class: cls }, [
    h('header', { class: 'card-header' }, [
      h('div', { class: 'card-title-group' }, [
        h('div', { class: 'card-title-line' }, [
          h('h3', { class: 'card-title', text: title }),
          options.windowLabel === undefined
            ? null
            : h('span', { class: 'chart-win-tag mono', text: options.windowLabel }),
        ]),
        options.subtitle === undefined
          ? null
          : h('p', { class: 'card-subtitle', text: options.subtitle }),
      ]),
      h('div', { class: 'card-actions' }, [...(options.actions ?? []), exportBtn, defBtn]),
    ]),
    cardBody,
  ]);
}

/**
 * 地层岩性纹理与五阶级元数据单一事实源（Strata Observatory）。
 *
 * 阶级三通道冗余编码：
 * 1. 矿物色 (--c0..--c4)
 * 2. 岩性纹理 (lith-0..lith-4)，同时支持 SVG <pattern> 与 Canvas createPattern
 * 3. 几何符号 (○ △ □ ◇ ☆)，由 glyph.ts 向量绘制
 *
 * 零 Math.random()；所有几何图案完全确定。
 */

const SVG_NS = 'http://www.w3.org/2000/svg';

export interface StratumMeta {
  readonly index: number;
  readonly code: string;
  readonly socialName: string;
  readonly rockName: string;
  readonly rockEn: string;
  readonly patternId: string;
  readonly cssVar: string;
  readonly tileWidth: number;
  readonly tileHeight: number;
  readonly patternDesc: string;
}

export const STRATA_META: readonly StratumMeta[] = Object.freeze([
  {
    index: 0,
    code: 'C0',
    socialName: '底层',
    rockName: '页岩',
    rockEn: 'Shale',
    patternId: 'lith-0',
    cssVar: 'var(--c0)',
    tileWidth: 12,
    tileHeight: 6,
    patternDesc: '水平短划 · 空心圆',
  },
  {
    index: 1,
    code: 'C1',
    socialName: '劳工层',
    rockName: '粉砂岩',
    rockEn: 'Siltstone',
    patternId: 'lith-1',
    cssVar: 'var(--c1)',
    tileWidth: 6,
    tileHeight: 6,
    patternDesc: '点状 · 三角',
  },
  {
    index: 2,
    code: 'C2',
    socialName: '中坚层',
    rockName: '灰岩',
    rockEn: 'Limestone',
    patternId: 'lith-2',
    cssVar: 'var(--c2)',
    tileWidth: 12,
    tileHeight: 8,
    patternDesc: '砖纹 · 方',
  },
  {
    index: 3,
    code: 'C3',
    socialName: '精英层',
    rockName: '片岩',
    rockEn: 'Schist',
    patternId: 'lith-3',
    cssVar: 'var(--c3)',
    tileWidth: 10,
    tileHeight: 6,
    patternDesc: '折线 · 菱',
  },
  {
    index: 4,
    code: 'C4',
    socialName: '顶层',
    rockName: '金矿脉',
    rockEn: 'Gold vein',
    patternId: 'lith-4',
    cssVar: 'var(--c4)',
    tileWidth: 6,
    tileHeight: 6,
    patternDesc: '斜线 · 星',
  },
]);

export function stratumMeta(classIndex: number): StratumMeta {
  return STRATA_META[classIndex] ?? STRATA_META[0]!;
}

export function stratumPatternUrl(classIndex: number): string {
  return `url(#${stratumMeta(classIndex).patternId})`;
}

export const BURN_IN_PATTERN_ID = 'strata-burn';

function svgEl<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | number>,
): SVGElementTagNameMap[K] {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [key, value] of Object.entries(attrs)) {
    el.setAttribute(key, String(value));
  }
  return el;
}

/**
 * 构建挂载于应用根部的共享隐藏 SVG `<defs>`（五层岩性纹理 + 预热斜纹 + 方向箭头）。
 * 全局只需挂载一次，页面内全部 SVG 图表、沉积时间尺与岩芯条均可直接 `url(#lith-c)` 复用。
 */
export function createSharedLithologySvg(): SVGSVGElement {
  const svg = svgEl('svg', {
    width: 0,
    height: 0,
    'aria-hidden': 'true',
    class: 'strata-shared-defs',
    style: 'position:absolute;width:0;height:0;overflow:hidden;pointer-events:none',
  });
  const defs = svgEl('defs', {});
  populateLithologyDefs(defs);
  svg.append(defs);
  return svg;
}

export function populateLithologyDefs(defs: SVGDefsElement): void {
  const strokeStyle = 'stroke:var(--ink-1);stroke-opacity:var(--pat-a);fill:none;stroke-width:0.9';
  const dotStyle = 'fill:var(--ink-1);fill-opacity:var(--pat-a)';

  // C0 页岩：错排水平短划
  const p0 = svgEl('pattern', {
    id: 'lith-0',
    width: 12,
    height: 6,
    patternUnits: 'userSpaceOnUse',
  });
  p0.append(svgEl('path', { d: 'M1 1.5h6M7 4.5h5M0 4.5h1', style: strokeStyle }));

  // C1 粉砂岩：均匀细点
  const p1 = svgEl('pattern', {
    id: 'lith-1',
    width: 6,
    height: 6,
    patternUnits: 'userSpaceOnUse',
  });
  p1.append(
    svgEl('circle', { cx: 1.5, cy: 1.5, r: 0.75, style: dotStyle }),
    svgEl('circle', { cx: 4.5, cy: 4.5, r: 0.75, style: dotStyle }),
  );

  // C2 灰岩：交错砖纹
  const p2 = svgEl('pattern', {
    id: 'lith-2',
    width: 12,
    height: 8,
    patternUnits: 'userSpaceOnUse',
  });
  p2.append(svgEl('path', { d: 'M0 0.5h12M0 4.5h12M0.5 0.5v4M6.5 4.5v4', style: strokeStyle }));

  // C3 片岩：连续折线叶理
  const p3 = svgEl('pattern', {
    id: 'lith-3',
    width: 10,
    height: 6,
    patternUnits: 'userSpaceOnUse',
  });
  p3.append(svgEl('path', { d: 'M0 4.5L2.5 1.5L5 4.5L7.5 1.5L10 4.5', style: strokeStyle }));

  // C4 金矿脉：45° 细斜线
  const p4 = svgEl('pattern', {
    id: 'lith-4',
    width: 6,
    height: 6,
    patternUnits: 'userSpaceOnUse',
  });
  p4.append(svgEl('path', { d: 'M-1 7L7 -1M-1 1L1 -1M5 7L7 5', style: strokeStyle }));

  // 预热段 0..365 斜纹
  const burn = svgEl('pattern', {
    id: BURN_IN_PATTERN_ID,
    width: 5,
    height: 5,
    patternUnits: 'userSpaceOnUse',
    patternTransform: 'rotate(45)',
  });
  burn.append(
    svgEl('path', {
      d: 'M0 0V5',
      style: 'stroke:var(--ink-1);stroke-opacity:0.28;stroke-width:1.2',
    }),
  );

  defs.append(p0, p1, p2, p3, p4, burn);
}

/**
 * 为 Canvas 2D 构造与 SVG 严格同源的岩性平铺纹理。
 * 在无离屏 Canvas 支持的测试环境（如 jsdom）返回 null，调用方安全退化为纯色。
 */
export function createCanvasLithologyPattern(
  ctx: CanvasRenderingContext2D,
  classIndex: number,
  inkStroke: string,
  inkFill: string,
): CanvasPattern | null {
  if (typeof document === 'undefined') return null;
  const meta = stratumMeta(classIndex);
  const tile = document.createElement('canvas');
  tile.width = meta.tileWidth;
  tile.height = meta.tileHeight;
  let tctx: CanvasRenderingContext2D | null = null;
  try {
    tctx = tile.getContext('2d');
  } catch {
    return null;
  }
  if (tctx === null) return null;

  tctx.strokeStyle = inkStroke;
  tctx.fillStyle = inkFill;
  tctx.lineWidth = 0.9;

  switch (meta.index) {
    case 0: // 页岩：水平短划
      tctx.beginPath();
      tctx.moveTo(1, 1.5);
      tctx.lineTo(7, 1.5);
      tctx.moveTo(7, 4.5);
      tctx.lineTo(12, 4.5);
      tctx.moveTo(0, 4.5);
      tctx.lineTo(1, 4.5);
      tctx.stroke();
      break;
    case 1: // 粉砂岩：点状
      tctx.beginPath();
      tctx.arc(1.5, 1.5, 0.8, 0, Math.PI * 2);
      tctx.arc(4.5, 4.5, 0.8, 0, Math.PI * 2);
      tctx.fill();
      break;
    case 2: // 灰岩：砖纹
      tctx.beginPath();
      tctx.moveTo(0, 0.5);
      tctx.lineTo(12, 0.5);
      tctx.moveTo(0, 4.5);
      tctx.lineTo(12, 4.5);
      tctx.moveTo(0.5, 0.5);
      tctx.lineTo(0.5, 4.5);
      tctx.moveTo(6.5, 4.5);
      tctx.lineTo(6.5, 8);
      tctx.stroke();
      break;
    case 3: // 片岩：折线
      tctx.beginPath();
      tctx.moveTo(0, 4.5);
      tctx.lineTo(2.5, 1.5);
      tctx.lineTo(5, 4.5);
      tctx.lineTo(7.5, 1.5);
      tctx.lineTo(10, 4.5);
      tctx.stroke();
      break;
    case 4: // 金矿脉：斜线
      tctx.beginPath();
      tctx.moveTo(-1, 7);
      tctx.lineTo(7, -1);
      tctx.moveTo(-1, 1);
      tctx.lineTo(1, -1);
      tctx.moveTo(5, 7);
      tctx.lineTo(7, 5);
      tctx.stroke();
      break;
  }

  try {
    return ctx.createPattern(tile, 'repeat');
  } catch {
    return null;
  }
}

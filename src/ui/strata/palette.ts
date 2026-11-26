import type { ThemeId } from '../state/ui-store.js';

/**
 * 画布与 SVG 统一调色板解析器：
 * 运行期从 documentElement 的 CSS 变量解析当前主题色值，确保 Canvas 与 DOM/SVG 零脱节；
 * 在无完整计算样式环境（如 jsdom）回落到与 tokens.css 逐一对应的确定性备用色表。
 */

export interface ResolvedStrataPalette {
  readonly theme: ThemeId;
  readonly ground: string;
  readonly surface: string;
  readonly sunken: string;
  readonly ink1: string;
  readonly ink2: string;
  readonly ink3: string;
  readonly rule: string;
  readonly rule2: string;
  readonly now: string;
  readonly nowInk: string;
  readonly warn: string;
  readonly danger: string;
  readonly classes: readonly [string, string, string, string, string];
  readonly bandAlpha: number;
  readonly patStroke: string;
  readonly patFill: string;
  readonly fontUi: string;
  readonly fontData: string;
}

const FALLBACK_PAPER: ResolvedStrataPalette = {
  theme: 'paper',
  ground: '#f2f4f7',
  surface: '#fafbfd',
  sunken: '#e8ecf1',
  ink1: '#181c24',
  ink2: '#464e5a',
  ink3: '#5f6774',
  rule: 'rgba(24, 28, 36, 0.11)',
  rule2: 'rgba(24, 28, 36, 0.22)',
  now: '#e26a1a',
  nowInk: '#a8470d',
  warn: '#9a6209',
  danger: '#a91e2c',
  classes: ['#646b77', '#4b8667', '#3f789a', '#7c4e82', '#b38626'],
  bandAlpha: 0.08,
  patStroke: 'rgba(24, 28, 36, 0.28)',
  patFill: 'rgba(24, 28, 36, 0.30)',
  fontUi: '"Atkinson Hyperlegible Next", "HarmonyOS Sans SC", "PingFang SC", sans-serif',
  fontData: '"Atkinson Hyperlegible Mono", "HarmonyOS Sans SC", ui-monospace, monospace',
};

const FALLBACK_OBSIDIAN: ResolvedStrataPalette = {
  theme: 'obsidian',
  ground: '#13161d',
  surface: '#1a1e27',
  sunken: '#0e1016',
  ink1: '#edf0f5',
  ink2: '#b6bcc8',
  ink3: '#8f96a4',
  rule: 'rgba(237, 240, 245, 0.11)',
  rule2: 'rgba(237, 240, 245, 0.22)',
  now: '#ef7f2e',
  nowInk: '#f49a52',
  warn: '#e0aa3a',
  danger: '#df565e',
  classes: ['#959ca9', '#77b897', '#6da7cc', '#b381ba', '#dfb457'],
  bandAlpha: 0.095,
  patStroke: 'rgba(237, 240, 245, 0.24)',
  patFill: 'rgba(237, 240, 245, 0.26)',
  fontUi: '"Atkinson Hyperlegible Next", "HarmonyOS Sans SC", "PingFang SC", sans-serif',
  fontData: '"Atkinson Hyperlegible Mono", "HarmonyOS Sans SC", ui-monospace, monospace',
};

function readVar(styles: CSSStyleDeclaration | null, name: string, fallback: string): string {
  if (styles === null) return fallback;
  const val = styles.getPropertyValue(name).trim();
  return val.length > 0 ? val : fallback;
}

export function resolveStrataPalette(theme: ThemeId): ResolvedStrataPalette {
  const fb = theme === 'paper' ? FALLBACK_PAPER : FALLBACK_OBSIDIAN;
  if (typeof window === 'undefined' || typeof document === 'undefined') return fb;
  const root = document.documentElement;
  // 若当前 DOM 的 data-theme 与请求主题不同，优先使用与请求主题一致的备用色，避免主题切换瞬间串色
  const domTheme = root.dataset['theme'];
  if (domTheme !== undefined && domTheme !== theme) return fb;
  let styles: CSSStyleDeclaration | null = null;
  try {
    styles = window.getComputedStyle(root);
  } catch {
    return fb;
  }
  const c0 = readVar(styles, '--c0', fb.classes[0]);
  const c1 = readVar(styles, '--c1', fb.classes[1]);
  const c2 = readVar(styles, '--c2', fb.classes[2]);
  const c3 = readVar(styles, '--c3', fb.classes[3]);
  const c4 = readVar(styles, '--c4', fb.classes[4]);
  const bandRaw = Number.parseFloat(readVar(styles, '--band-a', String(fb.bandAlpha)));

  return {
    theme,
    ground: readVar(styles, '--ground', fb.ground),
    surface: readVar(styles, '--surface', fb.surface),
    sunken: readVar(styles, '--sunken', fb.sunken),
    ink1: readVar(styles, '--ink-1', fb.ink1),
    ink2: readVar(styles, '--ink-2', fb.ink2),
    ink3: readVar(styles, '--ink-3', fb.ink3),
    rule: readVar(styles, '--rule', fb.rule),
    rule2: readVar(styles, '--rule-2', fb.rule2),
    now: readVar(styles, '--now', fb.now),
    nowInk: readVar(styles, '--now-ink', fb.nowInk),
    warn: readVar(styles, '--warn', fb.warn),
    danger: readVar(styles, '--danger', fb.danger),
    classes: [c0, c1, c2, c3, c4],
    bandAlpha: Number.isFinite(bandRaw) ? bandRaw : fb.bandAlpha,
    patStroke: fb.patStroke,
    patFill: fb.patFill,
    fontUi: readVar(styles, '--font-ui', fb.fontUi),
    fontData: readVar(styles, '--font-data', fb.fontData),
  };
}

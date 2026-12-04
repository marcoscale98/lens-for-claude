// The sidebar's glyphs as 16-pixel SVGs: one neutral grey reads on light and
// dark backgrounds alike (an SVG drawn as an image cannot inherit the text color).

const GREY = '#8a8a8a'

const svg = (body: string): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="${GREY}" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`

export const ICONS = {
  chevronRight: svg('<path d="M6.5 4.5 10 8l-3.5 3.5"/>'),
  chevronDown: svg('<path d="M4.5 6.5 8 10l3.5-3.5"/>'),
  file: svg('<path d="M4.5 2.5h4.25L11.5 5.25v8.25h-7z"/><path d="M8.5 2.5v3h3"/>'),
  code: svg('<path d="M6 4.5 2.5 8 6 11.5"/><path d="M10 4.5 13.5 8 10 11.5"/>'),
  web: svg('<circle cx="8" cy="8" r="5.5"/><path d="M2.5 8h11"/><path d="M8 2.5c1.6 1.6 2.3 3.4 2.3 5.5S9.6 11.9 8 13.5C6.4 11.9 5.7 10.1 5.7 8S6.4 4.1 8 2.5z"/>'),
  json: svg('<path d="M6 2.5c-1.4 0-1.6.8-1.6 2.3S4 7.4 3 8c1 .6 1.4 1.7 1.4 3.2S4.6 13.5 6 13.5"/><path d="M10 2.5c1.4 0 1.6.8 1.6 2.3S12 7.4 13 8c-1 .6-1.4 1.7-1.4 3.2s-.2 2.3-1.6 2.3"/>'),
  markdown: svg('<rect x="1.5" y="3.5" width="13" height="9" rx="1.5"/><path d="M4 10.5v-5l2 2.5 2-2.5v5"/><path d="M11.5 5.5v5"/><path d="M10 9l1.5 1.5L13 9"/>'),
  image: svg('<rect x="2" y="2.5" width="12" height="11" rx="1.5"/><circle cx="6" cy="6.3" r="1.2"/><path d="M2.5 12l3.5-3.5 2.5 2.5 2-2 3 3"/>'),
  gear: svg('<circle cx="8" cy="8" r="2.2"/><path d="M8 1.8v1.8M8 12.4v1.8M1.8 8h1.8M12.4 8h1.8M3.6 3.6l1.3 1.3M11.1 11.1l1.3 1.3M3.6 12.4l1.3-1.3M11.1 4.9l1.3-1.3"/>'),
  test: svg('<path d="M6 2.5h4"/><path d="M6.7 2.5v4L3.6 12a1 1 0 0 0 .9 1.5h7a1 1 0 0 0 .9-1.5L9.3 6.5v-4"/><path d="M5 10h6"/>'),
  lock: svg('<rect x="3.5" y="7" width="9" height="6.5" rx="1.2"/><path d="M5.5 7V5.2a2.5 2.5 0 0 1 5 0V7"/>'),
  skill: svg('<path d="M8 2.5l1.4 3.6 3.6 1.4-3.6 1.4L8 12.5l-1.4-3.6L3 7.5l3.6-1.4z"/>'),
  folder: svg('<path d="M2 4.5a1 1 0 0 1 1-1h3.2l1.3 1.5H13a1 1 0 0 1 1 1v6.5a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1z"/>'),
  search: svg('<circle cx="7" cy="7" r="4.5"/><path d="M10.4 10.4 14 14"/>'),
  collapse: svg('<path d="M5 3l3 3 3-3"/><path d="M5 13l3-3 3 3"/>'),
  expand: svg('<path d="M5 6l3-3 3 3"/><path d="M5 10l3 3 3-3"/>'),
  swap: svg('<path d="M3 5.5h9.5"/><path d="M10.5 3.5l2 2-2 2"/><path d="M13 10.5H3.5"/><path d="M5.5 8.5l-2 2 2 2"/>'),
  list: svg('<path d="M5.5 4h8M5.5 8h8M5.5 12h8"/><circle cx="2.8" cy="4" r=".6"/><circle cx="2.8" cy="8" r=".6"/><circle cx="2.8" cy="12" r=".6"/>'),
} as const

const CODE = new Set([
  'ts', 'tsx', 'js', 'jsx', 'mjs', 'cjs', 'mts', 'cts', 'toml', 'yaml', 'yml',
  'css', 'scss', 'less', 'py', 'java', 'kt', 'go', 'rs', 'rb', 'php', 'c', 'h', 'cpp', 'cs',
  'sh', 'bash', 'zsh', 'ps1', 'xml', 'sql', 'vue', 'svelte', 'lua', 'swift', 'd2', 'tf',
])
const WEB = new Set(['html', 'htm', 'svg'])
const IMAGE = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'ico', 'bmp', 'avif'])
const CONFIG = new Set([
  '.gitignore', '.gitattributes', '.editorconfig', '.npmrc', '.nvmrc', '.prettierrc',
  '.prettierignore', '.dockerignore', '.gitmodules', '.env',
])

export function fileIcon(name: string): string {
  const lower = name.toLowerCase()
  const dot = lower.lastIndexOf('.')
  const ext = dot > 0 ? lower.slice(dot + 1) : ''
  if (/\.(test|spec)\.[a-z]+$/.test(lower)) return ICONS.test
  if (lower.endsWith('.lock') || lower === 'package-lock.json' || lower === 'mise.lock') return ICONS.lock
  if (CONFIG.has(lower) || lower.startsWith('.env')) return ICONS.gear
  if (ext === 'md' || ext === 'mdx') return ICONS.markdown
  if (ext === 'json' || ext === 'jsonc') return ICONS.json
  if (IMAGE.has(ext)) return ICONS.image
  if (WEB.has(ext)) return ICONS.web
  if (CODE.has(ext)) return ICONS.code

  return ICONS.file
}

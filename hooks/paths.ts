// Paths as the mod compares them: forward slashes, drive letter upper case,
// Git Bash's /c/... turned into C:/..., and on Windows a lower-case key.

const DRIVE = /^[A-Za-z]:/

export const isWindowsPath = (path: string): boolean => DRIVE.test(path)

export function normalize(path: string, isWindows: boolean): string {
  let s = path.replace(/\\/g, '/')
  const bash = isWindows ? /^\/([a-zA-Z])(\/|$)/.exec(s) : null
  if (bash?.[1] !== undefined) {
    s = `${bash[1]}:/${s.slice(3)}`
  }
  const drive = DRIVE.exec(s)?.[0].toUpperCase() ?? ''
  const parts: string[] = []
  for (const seg of s.slice(drive.length).split('/')) {
    if (seg === '' || seg === '.') continue
    if (seg === '..') parts.pop()
    else parts.push(seg)
  }

  return `${drive}/${parts.join('/')}`
}

export function resolve(base: string, path: string, isWindows: boolean): string {
  const isAbsolute =
    DRIVE.test(path) || path.startsWith('/') || path.startsWith('\\')

  return normalize(isAbsolute ? path : `${base}/${path}`, isWindows)
}

export const keyOf = (path: string, isWindows: boolean): string =>
  isWindows ? path.toLowerCase() : path

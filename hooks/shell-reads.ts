// Which files a shell command reads, deduced from its text: the commands that
// print a file (cat, head, tail, sed, ...) and input redirections into them.
// A deduction, not a certainty: variables, globs and subshells are skipped.

import { resolve } from './paths'

type Token = { kind: 'word'; value: string; isPlain: boolean } | { kind: 'op'; value: string }

type Reader = {
  // Flags followed by a value that is not a file.
  valueFlags: readonly string[]
  // The first positional argument is a script (sed, awk) unless a flag gave one.
  hasScript?: boolean
  scriptFlags?: readonly string[]
  // Flags that make the command a writer, not a reader (sed -i).
  writeFlags?: readonly string[]
}

const READERS: Record<string, Reader> = {
  cat: { valueFlags: [] },
  tac: { valueFlags: [] },
  head: { valueFlags: ['-n', '-c'] },
  tail: { valueFlags: ['-n', '-c', '-s'] },
  less: { valueFlags: [] },
  more: { valueFlags: [] },
  nl: { valueFlags: ['-b', '-d', '-f', '-h', '-i', '-l', '-n', '-s', '-v', '-w'] },
  bat: {
    valueFlags: ['-l', '--language', '-r', '--line-range', '-H', '--highlight-line',
      '--style', '--theme', '-m', '--map-syntax', '--paging', '--color', '--wrap', '--tabs'],
  },
  sed: { valueFlags: ['-e', '-f', '-l'], hasScript: true, scriptFlags: ['-e', '-f'], writeFlags: ['-i', '--in-place'] },
  awk: { valueFlags: ['-f', '-v', '-F'], hasScript: true, scriptFlags: ['-f'] },
}

const WRAPPERS = new Set(['sudo', 'command', 'nohup', 'time', 'env'])
const OPERATORS = ['&&', '||', '|&', ';', '|', '&', '\n']

function tokenize(command: string): Token[] {
  const tokens: Token[] = []
  let word = ''
  let isWord = false
  let isPlain = true
  const flush = () => {
    if (isWord) tokens.push({ kind: 'word', value: word, isPlain })
    word = ''
    isWord = false
    isPlain = true
  }

  for (let i = 0; i < command.length; i++) {
    const c = command[i] ?? ''
    if (c === "'") {
      const end = command.indexOf("'", i + 1)
      const stop = end === -1 ? command.length : end
      word += command.slice(i + 1, stop)
      isWord = true
      isPlain = false
      i = stop
    } else if (c === '"') {
      let j = i + 1
      while (j < command.length && command[j] !== '"') {
        if (command[j] === '\\' && /["\\$`]/.test(command[j + 1] ?? '')) j++
        word += command[j]
        j++
      }
      isWord = true
      isPlain = false
      i = j
    } else if (c === '\\' && i + 1 < command.length && command[i + 1] !== '\n') {
      word += command[i + 1]
      isWord = true
      i++
    } else if (c === ' ' || c === '\t') {
      flush()
    } else if (c === '<' || c === '>') {
      // An fd number glued before a redirection (2>) belongs to it.
      if (/^\d+$/.test(word) && isPlain) {
        word = ''
        isWord = false
      }
      flush()
      let op = c
      while (command[i + 1] === '>' || command[i + 1] === '&' || command[i + 1] === '<') {
        op += command[i + 1]
        i++
      }
      tokens.push({ kind: 'op', value: op })
    } else {
      const op = OPERATORS.find(o => command.startsWith(o, i))
      if (op !== undefined) {
        flush()
        tokens.push({ kind: 'op', value: op === '\n' ? ';' : op })
        i += op.length - 1
      } else {
        word += c
        isWord = true
      }
    }
  }
  flush()

  return tokens
}

const isUsable = (t: { value: string; isPlain: boolean }): boolean =>
  t.value !== '' &&
  t.value !== '-' &&
  !t.value.includes('$') &&
  !t.value.includes('`') &&
  !(t.isPlain && /[*?[\]{}~]/.test(t.value))

const baseName = (word: string): string => word.replace(/\\/g, '/').split('/').pop() ?? word

/** Absolute paths of the files the command reads, each once. */
export function shellReads(command: string, cwd: string, isWindows: boolean): string[] {
  const found = new Set<string>()
  let dir = cwd
  let segment: Token[] = []

  const finish = () => {
    const words: { value: string; isPlain: boolean }[] = []
    const inputs: { value: string; isPlain: boolean }[] = []
    for (let i = 0; i < segment.length; i++) {
      const t = segment[i]
      if (t === undefined) continue
      if (t.kind === 'op') {
        const target = segment[i + 1]
        if (target?.kind === 'word') {
          if (t.value === '<') inputs.push(target)
          i++
        }
      } else {
        words.push(t)
      }
    }
    segment = []

    while (words[0] !== undefined && /^[A-Za-z_][A-Za-z0-9_]*=/.test(words[0].value)) words.shift()
    while (words[0] !== undefined && WRAPPERS.has(words[0].value)) words.shift()
    const name = words[0] === undefined ? '' : baseName(words[0].value).replace(/\.exe$/i, '')

    if (name === 'cd') {
      const to = words[1]
      if (to !== undefined && isUsable(to)) dir = resolve(dir, to.value, isWindows)
      return
    }
    const reader = READERS[name]
    if (reader === undefined) return

    const files: { value: string; isPlain: boolean }[] = [...inputs]
    let isScriptGiven = false
    let isOptionsOver = false
    let needsScript = reader.hasScript === true
    for (let i = 1; i < words.length; i++) {
      const w = words[i]
      if (w === undefined) continue
      if (!isOptionsOver && w.value === '--') {
        isOptionsOver = true
      } else if (!isOptionsOver && w.value.startsWith('-') && w.value.length > 1) {
        const flag = w.value.split('=')[0] ?? w.value
        if (reader.writeFlags?.some(f => flag === f || flag.startsWith(f))) return
        if (reader.scriptFlags?.includes(flag)) isScriptGiven = true
        if (reader.valueFlags.includes(flag) && !w.value.includes('=')) i++
      } else if (needsScript && !isScriptGiven) {
        needsScript = false
      } else {
        files.push(w)
      }
    }

    for (const f of files) {
      if (isUsable(f)) found.add(resolve(dir, f.value, isWindows))
    }
  }

  for (const t of tokenize(command)) {
    if (t.kind === 'op' && OPERATORS.includes(t.value)) finish()
    else segment.push(t)
  }
  finish()

  return [...found]
}

import { expect, test } from 'claude-code/testing'
import type { FsEntry } from 'claude-code'

import { shellReads } from '../hooks/shell-reads'

const ROOT = 'C:/proj'
const reads = (command: string) => shellReads(command, ROOT, true)

test('shell commands that print a file are read', async () => {
  expect(reads('cat README.md')).toEqual(['C:/proj/README.md'])
  expect(reads('head -n 20 src/a.ts && tail -5 "src/b c.ts"')).toEqual([
    'C:/proj/src/a.ts',
    'C:/proj/src/b c.ts',
  ])
  expect(reads("sed -n '1,40p' src/a.ts | grep foo")).toEqual(['C:/proj/src/a.ts'])
  expect(reads('cd src && cat a.ts')).toEqual(['C:/proj/src/a.ts'])
  expect(reads('cat /c/Users/x/notes.txt')).toEqual(['C:/Users/x/notes.txt'])
  expect(reads('awk -F, \'{print $1}\' data.csv')).toEqual(['C:/proj/data.csv'])
  expect(reads('cat < input.txt')).toEqual(['C:/proj/input.txt'])
})

test('what is not a read of a known file is left out', async () => {
  expect(reads('ls src')).toEqual([])
  expect(reads("sed -i 's/a/b/' src/a.ts")).toEqual([])
  expect(reads('cat *.md')).toEqual([])
  expect(reads('cat $FILE')).toEqual([])
  expect(reads('echo hi > out.txt')).toEqual([])
  expect(reads('grep -n foo src/a.ts')).toEqual([])
})

const PANE = {
  plugin: 'lens-for-claude',
  component: 'Pane',
  requestId: 'lens-for-claude',
  props: {
    title: 'Lens for Claude',
    isFocused: false,
    bodyColumns: 60,
    placement: 'dock',
    scroll: { offset: 0, bodyRows: 40 },
    view: {},
  },
} as const

const dir = (name: string): FsEntry => ({ name, kind: 'dir', size: 0, mtimeMs: 0, isLink: false })
const file = (name: string): FsEntry => ({ name, kind: 'file', size: 1, mtimeMs: 1, isLink: false })

const ROW_README = 'row:c:/proj/readme.md'
const ROW_SRC = 'row:c:/proj/src'
const ROW_A = 'row:c:/proj/src/a.ts'

test('the tree counts reads and the button switches the view', async ($, on) => {
  on('session.cwd', () => ({ value: 'C:\\proj' }))
  on('fs.list', (_, e) => ({
    value: /proj[\\/]?$/.test(e.path)
      ? [file('README.md'), dir('src'), dir('node_modules'), dir('.git')]
      : [file('a.ts')],
  }))
  on('fs.read', () => ({ value: 'node_modules/\n# note\n' }))
  on('tool.call', () => ({ result: {} }))

  await $.tool.call({ tool: 'Read', file_path: 'C:\\proj\\README.md' })
  await $.tool.call({ tool: 'Read', file_path: 'C:\\proj\\README.md' })
  await $.tool.call({ tool: 'Bash', command: 'cat README.md && head src/a.ts' })

  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface })
    expect((await ui.find({ key: ROW_README }))?.text).toContain('README.md')
    expect((await ui.find({ key: ROW_README }))?.text).toContain('2 + 1')
    expect((await ui.find({ key: ROW_SRC }))?.text).toContain('0 + 1')
    expect(await ui.find({ type: 'Text', text: /\.git/ })).toBeUndefined()
    expect((await ui.find({ key: 'dir:c:/proj/node_modules' }))?.props.dimColor).toBe(true)
    expect((await ui.find({ key: 'dir:c:/proj/src' }))?.props.dimColor).toBeUndefined()

    // A folder is closed until pressed; the files under it show once it opens.
    expect(await ui.find({ key: ROW_A })).toBeUndefined()
    await ui.press({ key: 'dir:c:/proj/src' })
    expect((await ui.find({ key: ROW_A }))?.text).toContain('0 + 1')
    await ui.press({ key: 'collapse' })
    expect(await ui.find({ key: ROW_A })).toBeUndefined()

    // With every folder closed the same button expands them, ignored ones aside.
    expect((await ui.find({ key: 'collapse' }))?.text).toBe('Expand')
    await ui.press({ key: 'collapse' })
    expect(await ui.find({ key: ROW_A })).toBeDefined()
    expect((await ui.find({ key: 'collapse' }))?.text).toBe('Collapse')
    await ui.press({ key: 'collapse' })

    await ui.press({ key: 'mode' })
    expect((await ui.find({ key: ROW_README }))?.text).toContain('3')
    expect((await ui.find({ key: ROW_README }))?.text).not.toContain('+')
    await ui.press({ key: 'mode' })
    await ui.unmount()
  }
})

test('the filter lists the matching files with their folder', async ($, on) => {
  on('session.cwd', () => ({ value: 'C:/proj' }))
  on('fs.list', (_, e) => ({
    value: /proj[\\/]?$/.test(e.path) ? [file('README.md'), dir('src')] : [file('a.ts')],
  }))

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.input({ key: 'filter', text: 'a.ts', kind: 'change' })
  expect((await ui.find({ key: ROW_A }))?.text).toContain('src')
  expect(await ui.find({ key: ROW_README })).toBeUndefined()
  await ui.input({ key: 'filter', text: 'zzz', kind: 'change' })
  expect((await ui.find({ type: 'Text', text: /No file/ }))?.text).toBe('No file matches.')
  await ui.unmount()
})

test('a file outside the folder shows its last two folders', async ($, on) => {
  on('session.cwd', () => ({ value: 'C:/proj' }))
  on('fs.list', () => ({ value: [] }))
  on('tool.call', () => ({ result: {} }))

  await $.tool.call({ tool: 'Read', file_path: 'C:/Users/me/.claude/dev-mods/abc/lens-for-claude/tests/a.test.tsx' })
  await $.tool.call({ tool: 'Read', file_path: 'C:/Users/me/notes/b.md' })

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const deep = await ui.find({ key: 'row:c:/users/me/.claude/dev-mods/abc/lens-for-claude/tests/a.test.tsx' })
  expect(deep?.text).toContain('~/…/lens-for-claude/tests')
  expect(deep?.text).not.toContain('dev-mods')
  expect((await ui.find({ key: 'row:c:/users/me/notes/b.md' }))?.text).toContain('~/notes')
  await ui.unmount()
})

test('the pane speaks the language Claude Code is set to', async ($, on) => {
  on('session.cwd', () => ({ value: 'C:/proj' }))
  on('fs.list', () => ({ value: [dir('src')] }))
  on('command.register', () => ({ value: { command: 'lens-for-claude' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('config.list', () => ({
    value: [{ key: 'language', label: 'Language', kind: 'string', value: 'italiano', provider: { kind: 'user' }, isLocked: false }],
  }) as never)

  await $.session.start({ cwd: 'C:/proj', surface: 'desktop', isInteractive: true })
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect((await ui.find({ key: 'collapse' }))?.text).toBe('Espandi')
  expect((await ui.find({ key: 'tab-files' }))?.text).toContain('File')
  await ui.unmount()
})

test('the pane opens only when the command asks for it', async ($, on) => {
  const opened: string[] = []
  on('session.cwd', () => ({ value: 'C:/proj' }))
  on('command.register', () => ({ value: { command: 'lens-for-claude' } }))
  on('ui.open', (_, e) => {
    opened.push(e.id)
    return { value: { isPlaced: true } }
  })
  on('session.start', (_, e) => ({ cwd: e.cwd }))

  await $.session.start({ cwd: 'C:/proj', surface: 'desktop', isInteractive: true })
  expect(opened).toEqual([])

  await $.command.run({
    command: 'lens-for-claude',
    args: '',
    origin: { kind: 'composer' },
    presentation: { isFullscreen: false, columns: 120 },
  })
  expect(opened).toEqual(['lens-for-claude'])
})

test('skills not opened stay hidden until asked for', async ($, on) => {
  on('session.cwd', () => ({ value: 'C:\\proj' }))
  on('session.usage', () => ({
    value: {
      context: {
        breakdown: {
          skills: {
            totalSkills: 2,
            includedSkills: 2,
            tokens: 10,
            skillFrontmatter: [
              { name: 'tdd', source: 'userSettings', tokens: 5 },
              { name: 'grilling', source: 'userSettings', tokens: 5 },
            ],
          },
        },
      },
    } as never,
  }))
  on('command.register', () => ({ value: { command: 'lens-for-claude' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('tool.call', () => ({ result: {} }))

  await $.session.start({ cwd: 'C:\\proj', surface: 'desktop', isInteractive: true })
  await $.tool.call({ tool: 'Skill', skill: 'tdd' })
  await $.tool.call({ tool: 'Skill', skill: 'tdd' })

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'tab-skills' })
  expect((await ui.find({ key: 'row:skill:tdd' }))?.text).toContain('2×')
  expect(await ui.find({ key: 'row:skill:grilling' })).toBeUndefined()

  await ui.press({ key: 'show-all' })
  expect((await ui.find({ key: 'row:skill:grilling' }))?.text).toContain('grilling')
  await ui.input({ key: 'skill-filter', text: 'gri', kind: 'change' })
  expect(await ui.find({ key: 'row:skill:tdd' })).toBeUndefined()
  await ui.unmount()
})

test('reads and skills from before the mod was on are counted once', async ($, on) => {
  on('session.cwd', () => ({ value: 'C:/proj' }))
  on('fs.list', () => ({ value: [file('README.md')] }))
  on('command.register', () => ({ value: { command: 'lens-for-claude' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.messages', (_, e) => ({
    value: (e as { agentId?: string }).agentId === 'a1'
      ? [{ role: 'assistant', text: '', toolUses: [{ tool_use_id: 'x', tool: 'Bash', input: { command: 'cat README.md' } }] }]
      : [{
          role: 'assistant',
          text: '',
          toolUses: [
            { tool_use_id: 'r', tool: 'Read', input: { file_path: 'C:\\proj\\README.md' } },
            { tool_use_id: 's', tool: 'Skill', input: { skill: 'tdd' } },
            { tool_use_id: 'a', tool: 'Agent', input: {}, agentId: 'a1' },
          ],
        }],
  }) as never)

  await $.session.start({ cwd: 'C:/proj', surface: 'desktop', isInteractive: true })
  await $.session.start({ cwd: 'C:/proj', surface: 'desktop', isInteractive: true })

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect((await ui.find({ key: ROW_README }))?.text).toContain('1 + 1')
  await ui.press({ key: 'tab-skills' })
  expect((await ui.find({ key: 'row:skill:tdd' }))?.text).toContain('1×')
  await ui.unmount()
})

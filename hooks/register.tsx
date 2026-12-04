import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { ListedSkill, ReadCount } from '../types'
import { ICONS, fileIcon } from './icons'
import { isWindowsPath, keyOf, normalize, resolve } from './paths'
import { shellReads } from './shell-reads'
import { type Lang, langOf, strings } from './strings'

const PANE = 'lens-for-claude'
const TITLE = 'Lens for Claude'
const MAX_ENTRIES = 400
const MAX_MATCHES = 200
const MAX_VISITS = 5000
const MAX_EXPAND = 200
const HIDDEN = new Set(['.git'])
// Folders a search does not walk into: big, and never what is looked for.
const HEAVY = new Set(['node_modules', '.git', '.venv', 'venv', '__pycache__', 'target', '.next'])
// A grey that reads on light and dark backgrounds alike.
const HOVER = 'rgba(128, 128, 128, 0.14)'
// Text sizes: names and counts one step above the surface's body text.
const SIZE = 'heading'
const META = 'body'

// Change a `shape` tag when that value's fields change: it declines what an
// earlier version stored, which outlives a reload.
const reads = atom({ plugin: 'lens-for-claude', key: 'reads' } as const, {}, { shape: 'reads-1' })
const skillUses = atom({ plugin: 'lens-for-claude', key: 'skillUses' } as const, {}, { shape: 'uses-1' })
const skillList = atom({ plugin: 'lens-for-claude', key: 'skillList' } as const, [], { shape: 'list-1' })
const expanded = atom({ plugin: 'lens-for-claude', key: 'expanded' } as const, [])
const mode = atom({ plugin: 'lens-for-claude', key: 'mode' } as const, 'split')
const tab = atom({ plugin: 'lens-for-claude', key: 'tab' } as const, 'files')
const seeded = atom({ plugin: 'lens-for-claude', key: 'seeded' } as const, false)
const filter = atom({ plugin: 'lens-for-claude', key: 'filter' } as const, '')
const skillFilter = atom({ plugin: 'lens-for-claude', key: 'skillFilter' } as const, '')
const showAllSkills = atom({ plugin: 'lens-for-claude', key: 'showAllSkills' } as const, false)
const lang = atom({ plugin: 'lens-for-claude', key: 'lang' } as const, 'en')

type $ = EngineInterface

// The pane speaks the language Claude Code is set to answer in (the `language`
// setting); unset, the system's. The app's own display language is not exposed.
async function detectLang($: $): Promise<Lang> {
  const row = (await $.config.list().catch(() => [])).find(r => r.key === 'language')
  const fromSetting = row === undefined ? undefined : langOf(String(row.value))
  if (fromSetting !== undefined) return fromSetting

  return langOf(Intl.DateTimeFormat().resolvedOptions().locale) ?? 'en'
}

async function refreshLang($: $): Promise<Lang> {
  const found = await detectLang($).catch((): Lang => 'en')
  if ((await read($, lang)) !== found) await update($, lang, () => found)

  return found
}

async function count($: $, paths: readonly string[], kind: 'direct' | 'shell'): Promise<void> {
  if (paths.length === 0) return
  await update($, reads, all => {
    const next = { ...all }
    for (const path of paths) {
      const key = keyOf(path, isWindowsPath(path))
      const was = next[key] ?? { path, direct: 0, shell: 0 }
      next[key] = { ...was, [kind]: was[kind] + 1 }
    }

    return next
  })
}

async function refreshSkills($: $): Promise<void> {
  const usage = await $.session.usage({ breakdown: 'summary' })
  const listed = usage.context.breakdown?.skills?.skillFrontmatter ?? []
  const list: ListedSkill[] = listed.map(s => ({
    name: s.name,
    source: String(s.source),
    ...(s.pluginName === undefined ? {} : { pluginName: s.pluginName }),
  }))
  await update($, skillList, () => list)
}

// Once per session: what happened before the mod was on, read back from the
// conversation and its subagents. A reload finds `seeded` set and skips it.
async function backfill($: $): Promise<void> {
  if (await read($, seeded)) return
  await update($, seeded, () => true)

  const cwd = await $.session.cwd()
  const isWindows = isWindowsPath(cwd)
  const root = normalize(cwd, isWindows)
  const direct: string[] = []
  const shell: string[] = []
  const skills: string[] = []

  const scan = async (agentId?: string): Promise<void> => {
    const rows = await $.session.messages(agentId === undefined ? {} : { agentId })
    if (!Array.isArray(rows)) return
    for (const row of rows) {
      for (const use of row.toolUses) {
        if (use.isError === true) continue
        const input = use.input
        if (use.tool === 'Read' && typeof input.file_path === 'string') {
          direct.push(resolve(root, input.file_path, isWindows))
        } else if (use.tool === 'Bash' && typeof input.command === 'string') {
          shell.push(...shellReads(input.command, root, isWindows))
        } else if (use.tool === 'Skill' && typeof input.skill === 'string') {
          skills.push(input.skill)
        }
        if (agentId === undefined && typeof use.agentId === 'string') await scan(use.agentId)
      }
    }
  }
  await scan()

  await count($, direct, 'direct')
  await count($, shell, 'shell')
  if (skills.length > 0) {
    await update($, skillUses, uses => {
      const next = { ...uses }
      for (const name of skills) next[name] = (next[name] ?? 0) + 1

      return next
    })
  }
}

// The names the root .gitignore excludes, drawn dim as the sidebar does.
// Simple patterns only: a bare name or a glob of one name, at any depth.
async function ignoredNames($: $, root: string): Promise<(name: string) => boolean> {
  let text = ''
  try {
    text = String(await $.fs.read(`${root}/.gitignore`))
  } catch {
    return () => false
  }
  const exact = new Set<string>()
  const globs: RegExp[] = []
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim()
    if (line === '' || line.startsWith('#') || line.startsWith('!')) continue
    const name = line.replace(/^\//, '').replace(/\/$/, '')
    if (name.includes('/')) continue
    if (/[*?]/.test(name)) {
      const body = name.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.')
      globs.push(new RegExp(`^${body}$`))
    } else {
      exact.add(name)
    }
  }

  return name => exact.has(name) || globs.some(g => g.test(name))
}

const total = (c: ReadCount): number => c.direct + c.shell

const byFolderThenName = (
  a: { kind: string; name: string },
  b: { kind: string; name: string },
): number =>
  a.kind === 'dir' && b.kind !== 'dir' ? -1
  : b.kind === 'dir' && a.kind !== 'dir' ? 1
  : a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })

// A folder kept to its start and its last two folders, `~/…/hooks/tests`, so
// the part that tells two files apart stays in view: the surfaces cut text at
// its end whatever the Text asks.
const shortPath = (path: string): string => {
  const parts = path.replace(/^([A-Za-z]:)?\/Users\/[^/]+/, '~').split('/')

  return parts.length <= 4 ? parts.join('/') : [parts[0], '…', ...parts.slice(-2)].join('/')
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const started = await next(e)
    const t = strings(await refreshLang($))
    await $.command.register({ name: 'lens-for-claude', description: t.commandDescription })
    void $.ui.open({ id: PANE, title: TITLE })
    await refreshSkills($).catch(() => undefined)
    await backfill($).catch(() => undefined)

    return started
  })

  on('command.run', { command: 'lens-for-claude' }, async $ => {
    await $.ui.open({ id: PANE, title: TITLE })

    return { text: strings(await read($, lang)).commandDone }
  })

  on('turn.complete', async ($, e, next) => {
    await refreshSkills($).catch(() => undefined)
    await refreshLang($)

    return next(e)
  })

  // A skill opened by the model is a Skill tool call. The skill's own load event
  // (`skill.prompt`) is not used: a security plugin of the engine runs first and
  // can pass it on past the mods, so the mod would never hear it.
  on('tool.call', { tool: 'Skill' }, async ($, e, next) => {
    const ran = await next(e)
    if (ran.deny === undefined && ran.isError !== true) {
      await update($, skillUses, uses => ({ ...uses, [e.skill]: (uses[e.skill] ?? 0) + 1 }))
    }

    return ran
  }).catch(($, e, next) => next(e))

  on('tool.call', { tool: 'Read' }, async ($, e, next) => {
    const ran = await next(e)
    if (ran.deny === undefined && ran.isError !== true) {
      const cwd = await $.session.cwd()
      const isWindows = isWindowsPath(cwd)
      await count($, [resolve(normalize(cwd, isWindows), e.file_path, isWindows)], 'direct')
    }

    return ran
  }).catch(($, e, next) => next(e))

  on('tool.call', { tool: 'Bash' }, async ($, e, next) => {
    const ran = await next(e)
    if (ran.deny === undefined && ran.isError !== true) {
      const cwd = await $.session.cwd()
      const isWindows = isWindowsPath(cwd)
      await count($, shellReads(e.command, normalize(cwd, isWindows), isWindows), 'shell')
    }

    return ran
  }).catch(($, e, next) => next(e))

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const el = $.ui.resolve(e)
    const { Box, Text, Button, Input } = el
    const Svg = 'Svg' in el ? el.Svg : undefined
    const all = await read($, reads)
    const uses = await read($, skillUses)
    const counts = Object.values(all)
    const readTotal = counts.reduce((sum, c) => sum + total(c), 0)
    const opened = Object.keys(uses).length
    const t = strings(await read($, lang))

    if (e.props.placement === 'widget') {
      return <Text>{t.glance(readTotal, opened)}</Text>
    }

    // A 16-pixel glyph where the surface draws SVG, a character where it doesn't.
    const glyph = (source: string, alt: string, fallback: string): JSX.Element =>
      Svg === undefined ? (
        <Text dimColor>{fallback}</Text>
      ) : (
        <Svg source={source} alt={alt} width={16} height={16} />
      )

    const view = await read($, mode)
    const list = await read($, skillList)
    const cwd = await $.session.cwd()
    const isWindows = isWindowsPath(cwd)
    const root = normalize(cwd, isWindows)
    const rootKey = keyOf(root, isWindows)

    // Secondary words (a folder, a source, a legend) one step under the names.
    // A long one is cut in the middle, so both its ends stay readable.
    const meta = (text: string): JSX.Element => (
      <Text dimColor size={META} wrap="truncate-middle">
        {text}
      </Text>
    )

    // A count in the legend's colors: direct reads blue, terminal reads orange.
    const countView = (c: ReadCount): JSX.Element =>
      view === 'split' ? (
        <Text size={SIZE} weight="medium" tabular>
          <Text color="suggestion">{c.direct}</Text>
          <Text dimColor> + </Text>
          <Text color="warning">{c.shell}</Text>
        </Text>
      ) : (
        <Text color="suggestion" size={SIZE} weight="medium" tabular>
          {total(c)}
        </Text>
      )

    // One row of the list: indent, glyph, the name, its count right beside it,
    // then any secondary words, which give way first when the row is narrow.
    const row = (
      key: string,
      depth: number,
      lead: JSX.Element,
      name: JSX.Element,
      count?: JSX.Element,
      note?: string,
    ): JSX.Element => (
      <Box
        key={`row:${key}`}
        flexDirection="row"
        alignItems="center"
        gap={1}
        paddingLeft={depth * 2}
        paddingRight={1}
        paddingY={0}
        hover={{ backgroundColor: HOVER }}
      >
        {lead}
        <Box flexShrink={0}>{name}</Box>
        {count}
        {note !== undefined && <Box flexShrink={1}>{meta(note)}</Box>}
      </Box>
    )

    // A heading as the side panel draws them: plain, a little heavier.
    const section = (text: string): JSX.Element => (
      <Box marginTop={1}>
        <Text size={META} weight="semibold">
          {text}
        </Text>
      </Box>
    )

    // A line of the summary: glyph and label on the left, the value on the right.
    const info = (icon: string, labelText: string, value: JSX.Element): JSX.Element => (
      <Box flexDirection="row" alignItems="center" justifyContent="space-between" gap={2}>
        <Box flexDirection="row" alignItems="center" gap={1}>
          {glyph(icon, labelText, '·')}
          <Text size={SIZE}>{labelText}</Text>
        </Box>
        {value}
      </Box>
    )

    // A quiet button with its glyph, at the secondary size.
    const action = (key: string, icon: string, text: string, onPress: () => unknown): JSX.Element => (
      <Box flexDirection="row" alignItems="center" gap={1}>
        {glyph(icon, text, '')}
        <Button key={key} plain dimColor onPress={onPress}>
          <Text size={META}>{text}</Text>
        </Button>
      </Box>
    )

    // The search field, a magnifier before it as in the sidebar.
    const searchField = (key: string, placeholder: string, value: string, onChange: (v: string) => unknown) => (
      <Box flexDirection="row" alignItems="center" gap={1}>
        {glyph(ICONS.search, placeholder, '')}
        <Box flexGrow={1}>
          <Input key={key} placeholder={placeholder} value={value} onInput={onChange} onSubmit={onChange} />
        </Box>
      </Box>
    )

    // The tabs already carry the totals: the summary names only the folder.
    const summary = (
      <Box flexDirection="column" gap={0}>
        {section(t.session)}
        {info(ICONS.folder, t.folder, meta(root.split('/').pop() || root))}
      </Box>
    )

    const current = await read($, tab)
    const tabs = (
      <Box flexDirection="row" gap={1} marginTop={1}>
        <Button
          key="tab-files"
          label={`${t.tabFiles} · ${readTotal}`}
          {...(current === 'files' ? { variant: 'primary' as const } : {})}
          onPress={() => update($, tab, () => 'files')}
        />
        <Button
          key="tab-skills"
          label={`${t.tabSkills} · ${opened}`}
          {...(current === 'skills' ? { variant: 'primary' as const } : {})}
          onPress={() => update($, tab, () => 'skills')}
        />
      </Box>
    )
    const header = (
      <Box flexDirection="column">
        {summary}
        {tabs}
      </Box>
    )

    if (current === 'skills') {
      const showAll = await read($, showAllSkills)
      const needle = (await read($, skillFilter)).trim().toLowerCase()
      const names = new Map(list.map(s => [s.name, s]))
      for (const name of Object.keys(uses)) {
        if (!names.has(name)) names.set(name, { name, source: t.notListed })
      }
      const shown = [...names.values()]
        .filter(s => (showAll || (uses[s.name] ?? 0) > 0) && s.name.toLowerCase().includes(needle))
        .sort((a, b) => (uses[b.name] ?? 0) - (uses[a.name] ?? 0) || a.name.localeCompare(b.name))
      const hidden = names.size - opened

      return (
        <Box flexDirection="column" gap={1}>
          {header}
          {searchField('skill-filter', t.filterSkills, needle, value => update($, skillFilter, () => value))}
          <Box flexDirection="row" alignItems="center" justifyContent="space-between">
            {meta(showAll ? t.allSkills(names.size) : t.openedOnly)}
            {action('show-all', ICONS.list, showAll ? t.showOpenedOnly : t.showAll(hidden), () =>
              update($, showAllSkills, v => !v),
            )}
          </Box>
          <Box flexDirection="column">
            {shown.length === 0 && (
              <Text dimColor size={SIZE}>
                {needle === '' ? t.noSkillOpened : t.noSkillMatches}
              </Text>
            )}
            {shown.map(s => {
              const n = uses[s.name] ?? 0

              return row(
                `skill:${s.name}`,
                0,
                glyph(ICONS.skill, 'skill', '✦'),
                <Text size={SIZE} dimColor={n === 0}>
                  {s.name}
                </Text>,
                n > 0 ? (
                  <Text color="suggestion" size={SIZE} weight="medium" tabular>
                    {n}×
                  </Text>
                ) : undefined,
                s.pluginName ?? s.source,
              )
            })}
          </Box>
        </Box>
      )
    }

    const open = new Set(await read($, expanded))
    const needle = (await read($, filter)).trim().toLowerCase()
    const isIgnored = await ignoredNames($, root)

    // Every folder worth opening, for the expand button: not ignored, not a heavy one.
    const allFolders = async (): Promise<string[]> => {
      const found: string[] = []
      const walk = async (dir: string): Promise<void> => {
        if (found.length >= MAX_EXPAND) return
        let entries
        try {
          entries = await $.fs.list(dir)
        } catch {
          return
        }
        for (const entry of entries) {
          if (entry.kind !== 'dir' || HEAVY.has(entry.name) || isIgnored(entry.name)) continue
          if (found.length >= MAX_EXPAND) return
          const path = `${dir}/${entry.name}`
          found.push(keyOf(path, isWindows))
          await walk(path)
        }
      }
      await walk(root)

      return found
    }

    // Each folder's sum: every read adds to the folders above it.
    const folders = new Map<string, ReadCount>()
    for (const c of counts) {
      let key = keyOf(c.path, isWindows)
      while (key.includes('/') && key !== rootKey) {
        key = key.slice(0, key.lastIndexOf('/'))
        const was = folders.get(key) ?? { path: key, direct: 0, shell: 0 }
        folders.set(key, { ...was, direct: was.direct + c.direct, shell: was.shell + c.shell })
      }
    }
    const countOf = (key: string, isDir: boolean): JSX.Element | undefined => {
      const c = isDir ? folders.get(key) : all[key]

      return c === undefined ? undefined : countView(c)
    }

    const folderRow = (path: string, name: string, depth: number, isDim: boolean): JSX.Element => {
      const key = keyOf(path, isWindows)
      const isOpen = open.has(key)

      return row(
        key,
        depth,
        glyph(isOpen ? ICONS.chevronDown : ICONS.chevronRight, isOpen ? 'aperta' : 'chiusa', isOpen ? '▾' : '▸'),
        <Button
          key={`dir:${key}`}
          plain
          {...(isDim ? { dimColor: true } : {})}
          onPress={() =>
            update($, expanded, list => (list.includes(key) ? list.filter(k => k !== key) : [...list, key]))
          }
        >
          <Text size={SIZE}>{name}</Text>
        </Button>,
        countOf(key, true),
      )
    }

    const fileRow = (path: string, name: string, depth: number, isDim: boolean, note?: string): JSX.Element => {
      const key = keyOf(path, isWindows)

      return row(
        key,
        depth,
        glyph(fileIcon(name), 'file', ' '),
        <Text size={SIZE} dimColor={isDim}>
          {name}
        </Text>,
        countOf(key, false),
        note,
      )
    }

    const tree = async (dir: string, depth: number, isDimAbove: boolean): Promise<JSX.Element[]> => {
      let entries
      try {
        entries = await $.fs.list(dir)
      } catch {
        return [<Text dimColor>{t.unreadable}</Text>]
      }
      const shown = entries.filter(x => !HIDDEN.has(x.name)).sort(byFolderThenName)
      const out: JSX.Element[] = []
      for (const entry of shown.slice(0, MAX_ENTRIES)) {
        const path = `${dir === '/' ? '' : dir}/${entry.name}`
        const isDim = isDimAbove || isIgnored(entry.name)
        if (entry.kind === 'dir') {
          out.push(folderRow(path, entry.name, depth, isDim))
          if (open.has(keyOf(path, isWindows))) out.push(...(await tree(path, depth + 1, isDim)))
        } else {
          out.push(fileRow(path, entry.name, depth, isDim))
        }
      }
      if (shown.length > MAX_ENTRIES) {
        out.push(
          <Box paddingLeft={depth * 2}>
            <Text dimColor>{t.more(shown.length - MAX_ENTRIES)}</Text>
          </Box>,
        )
      }

      return out
    }

    // With a filter, a flat list of matching names, each with its folder.
    const search = async (): Promise<JSX.Element[]> => {
      const out: JSX.Element[] = []
      let visits = 0
      const walk = async (dir: string, isDimAbove: boolean): Promise<void> => {
        if (out.length >= MAX_MATCHES || visits > MAX_VISITS) return
        let entries
        try {
          entries = await $.fs.list(dir)
        } catch {
          return
        }
        for (const entry of [...entries].sort(byFolderThenName)) {
          visits += 1
          if (HIDDEN.has(entry.name) || out.length >= MAX_MATCHES) continue
          const path = `${dir}/${entry.name}`
          const isDim = isDimAbove || isIgnored(entry.name)
          if (entry.name.toLowerCase().includes(needle)) {
            const where = dir.slice(root.length + 1)
            out.push(
              entry.kind === 'dir'
                ? folderRow(path, entry.name, 0, isDim)
                : fileRow(path, entry.name, 0, isDim, where === '' ? undefined : shortPath(where)),
            )
          }
          if (entry.kind === 'dir' && !HEAVY.has(entry.name) && !isIgnored(entry.name)) await walk(path, isDim)
        }
      }
      await walk(root, false)

      return out
    }

    const outside = counts
      .filter(c => !keyOf(c.path, isWindows).startsWith(`${rootKey}/`))
      .sort((a, b) => total(b) - total(a))
    const body = needle === '' ? await tree(root, 0, false) : await search()

    return (
      <Box flexDirection="column" gap={1}>
        {header}
        {searchField('filter', t.filterFiles, needle, value => update($, filter, () => value))}
        <Box flexDirection="row" alignItems="center" justifyContent="space-between" gap={2}>
          {view === 'split' ? (
            <Text size={META}>
              <Text color="suggestion">■</Text>
              <Text dimColor> {t.direct}   </Text>
              <Text color="warning">■</Text>
              <Text dimColor> {t.shell}</Text>
            </Text>
          ) : (
            <Text size={META}>
              <Text color="suggestion">■</Text>
              <Text dimColor> {t.totalReads}</Text>
            </Text>
          )}
          <Box flexDirection="row" gap={2}>
            {action('mode', ICONS.swap, view === 'split' ? t.showTotal : t.splitSources, () =>
              update($, mode, m => (m === 'split' ? 'total' : 'split')),
            )}
            {open.size > 0
              ? action('collapse', ICONS.collapse, t.collapse, () => update($, expanded, () => []))
              : action('collapse', ICONS.expand, t.expand, async () => {
                  const folders = await allFolders()
                  await update($, expanded, () => folders)
                })}
          </Box>
        </Box>
        <Box flexDirection="column">
          {body.length === 0 ? (
            <Text dimColor size={SIZE}>
              {needle === '' ? t.emptyFolder : t.noFileMatches}
            </Text>
          ) : (
            body
          )}
        </Box>
        {outside.length > 0 && section(t.outside)}
        {outside.length > 0 && (
          <Box flexDirection="column">
            {outside.map(c => {
              const cut = c.path.lastIndexOf('/')

              return fileRow(c.path, c.path.slice(cut + 1), 0, false, shortPath(c.path.slice(0, cut)))
            })}
          </Box>
        )}
      </Box>
    )
  })
}

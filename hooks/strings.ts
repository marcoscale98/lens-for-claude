// The pane's words in the languages it speaks. English is the fallback.

export type Lang = 'it' | 'en'

const IT = {
  session: 'Sessione',
  folder: 'Cartella',
  tabFiles: 'File',
  tabSkills: 'Skill',
  filterFiles: 'Filtra file',
  filterSkills: 'Filtra skill',
  direct: 'Dirette',
  shell: 'Da terminale',
  totalReads: 'Letture totali',
  showTotal: 'Mostra totale',
  splitSources: 'Separa le fonti',
  collapse: 'Comprimi',
  expand: 'Espandi',
  emptyFolder: 'Cartella vuota.',
  noFileMatches: 'Nessun file corrisponde.',
  outside: 'Fuori dalla cartella',
  unreadable: 'cartella non leggibile',
  more: (n: number) => `… altri ${n}`,
  allSkills: (n: number) => `Tutte le ${n} skill`,
  openedOnly: 'Solo quelle aperte',
  showOpenedOnly: 'Solo le aperte',
  showAll: (n: number) => `Mostra tutte (+${n})`,
  noSkillOpened: 'Nessuna skill aperta in questa sessione.',
  noSkillMatches: 'Nessuna skill corrisponde.',
  notListed: 'non in elenco',
  glance: (reads: number, skills: number) => `${reads} letture · ${skills} skill aperte`,
  commandDescription: 'Apre il pannello Lens for Claude: skill caricate e letture dei file',
  commandDone: 'Pannello Lens for Claude aperto.',
}

const EN: typeof IT = {
  session: 'Session',
  folder: 'Folder',
  tabFiles: 'Files',
  tabSkills: 'Skills',
  filterFiles: 'Filter files',
  filterSkills: 'Filter skills',
  direct: 'Direct',
  shell: 'From terminal',
  totalReads: 'Total reads',
  showTotal: 'Show total',
  splitSources: 'Split sources',
  collapse: 'Collapse',
  expand: 'Expand',
  emptyFolder: 'Empty folder.',
  noFileMatches: 'No file matches.',
  outside: 'Outside the folder',
  unreadable: 'folder not readable',
  more: (n: number) => `… ${n} more`,
  allSkills: (n: number) => `All ${n} skills`,
  openedOnly: 'Opened only',
  showOpenedOnly: 'Opened only',
  showAll: (n: number) => `Show all (+${n})`,
  noSkillOpened: 'No skill opened in this session.',
  noSkillMatches: 'No skill matches.',
  notListed: 'not listed',
  glance: (reads: number, skills: number) => `${reads} reads · ${skills} skills opened`,
  commandDescription: 'Opens the Lens for Claude pane: loaded skills and file reads',
  commandDone: 'Lens for Claude pane opened.',
}

export const strings = (lang: Lang): typeof IT => (lang === 'it' ? IT : EN)

// "italiano", "Italian", "it", "it-IT" all read as Italian; anything else as English.
export const langOf = (value: string): Lang | undefined => {
  const v = value.trim().toLowerCase()
  if (v === '') return undefined

  return /^(it|ital)/.test(v) ? 'it' : 'en'
}

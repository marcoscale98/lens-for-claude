export type ReadCount = { path: string; direct: number; shell: number }
export type ListedSkill = { name: string; source: string; pluginName?: string }

declare module 'claude-code' {
  interface PluginState {
    'lens-for-claude': {
      reads: Shaped<Record<string, ReadCount>>
      skillUses: Shaped<Record<string, number>>
      skillList: Shaped<ListedSkill[]>
      expanded: string[]
      mode: 'split' | 'total'
      tab: 'files' | 'skills'
      seeded: boolean
      filter: string
      skillFilter: string
      showAllSkills: boolean
      lang: 'it' | 'en'
    }
  }
}

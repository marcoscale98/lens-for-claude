# Lens for Claude

A Claude Code mod that shows, in a pane beside the chat, what the model has looked at in the current session:

- **Files**: the working folder as a tree, like the sidebar's file explorer, with the number of times each file was read next to its name. A folder shows the sum of the reads below it.
- **Skills**: the skills the model has opened in this session, with how many times. A switch shows every skill the model has in its context.

The pane speaks Italian or English, following the language Claude Code is set to answer in (the `language` setting), or the system's language when that is not set.

## Install

At the prompt of a Claude Code terminal session:

```
/plugin install lens-for-claude --marketplace marcoscale98/lens-for-claude
```

Answer `y` to add the marketplace, then pick a scope. From a shell:

```
claude plugin install lens-for-claude --marketplace marcoscale98/lens-for-claude
```

In the desktop app, where `/plugin` does not run: click **+** next to the prompt box, then **Plugins**, **Add marketplace** with `marcoscale98/lens-for-claude`, then **Add plugin**.

The pane stays closed until you ask for it: type `/lens-for-claude` to open it. Reads are counted from the start of the session either way.

## How reads are counted

Each file shows two numbers, `direct + terminal`, or their total if you press **Show total**:

- **Direct** (blue): reads through Claude Code's own file-reading tool. These are certain.
- **From terminal** (orange): files printed by a shell command, such as `cat`, `head`, `tail`, `sed`, `awk`, `less`, `bat`, `nl` or an input redirection (`< file`). These are deduced from the command's text, so they can miss or misplace a read:
  - variables (`cat $FILE`), globs (`cat *.md`) and subshells are not followed;
  - a `cd` in one command followed by a `cat` in a later one is resolved against the session's folder;
  - `grep` is not counted: it searches a file but does not show it whole.

Counting covers the current session, subagents included. When the mod is switched on in a session already under way, it reads the conversation back once, so earlier reads and skills are counted too.

Files read outside the working folder are listed under **Outside the folder**, with a shortened path.

## Files tab

- Folders open and close with a click; **Collapse** closes them all, and turns into **Expand** when everything is closed.
- **Filter files** lists the files whose name matches, each with its folder.
- Names that the root `.gitignore` excludes (such as `node_modules`) are drawn dim, as the sidebar does, and are skipped by **Expand** and by the filter.

## Skills tab

- By default only the skills opened in this session are listed; **Show all** adds the rest, dimmed.
- **Filter skills** narrows the list by name.
- A skill counts as opened when the model loads it through its Skill tool. A skill you start yourself by typing its slash command is not counted.

## Development

The mod is a Claude Code hooks module: `hooks/register.tsx` is the entry point, `types/index.d.ts` its state contract.

To run it from a local checkout, start Claude Code with:

```
claude --plugin-dir <path to this folder>
```

Checks:

```
claude plugin validate .
claude plugin test .
```

## License

[MIT](LICENSE)

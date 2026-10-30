# emil.js from Quarto agent skill

An [agent skill](https://docs.claude.com/en/docs/claude-code/skills) that teaches a coding agent (Claude Code and compatible tools) to convert a Quarto revealjs deck (a `.qmd`) into an emil.js Markdown deck. It is documentation for agents: no runtime, no dependency. The agent does the conversion by editing text and uses `emiljs build` to check the result.

It targets a single `.qmd`, converts statically (executed chunk output becomes a todo, nothing is run), and flags what cannot carry over instead of dropping it. Install it next to the [`emiljs` skill](../emiljs/README.md), which it links to for the target syntax.

## Install

Copy or symlink this folder so the agent finds it.

For one project (from the project root):

```sh
mkdir -p .claude/skills
ln -s /path/to/emil.js/skills/emiljs-from-quarto .claude/skills/emiljs-from-quarto
ln -s /path/to/emil.js/skills/emiljs .claude/skills/emiljs
```

For every project:

```sh
ln -s /path/to/emil.js/skills/emiljs-from-quarto ~/.claude/skills/emiljs-from-quarto
ln -s /path/to/emil.js/skills/emiljs ~/.claude/skills/emiljs
```

The skill loads when you ask to convert Quarto or revealjs slides to emil.js.

## Contents

- `SKILL.md`: when to use it, quick start, rules, and tables linking to every reference
- `references/`: the workflow, the structure rules (YAML, slide breaks, per-slide options, canvas math), the content rules, and the todo kinds
- `examples/`: two `before.qmd` and `after.md` pairs, built in a test

See `../GENERATION.md` for how the pack is kept in sync.

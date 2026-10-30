# emil.js agent skill

An [agent skill](https://docs.claude.com/en/docs/claude-code/skills) that teaches a coding agent (Claude Code and compatible tools) how to write, edit and build emil.js decks. It is documentation for agents: no runtime, no dependency, and it works without installing any emil.js package.

## Install

Copy or symlink this folder so the agent finds it.

For one project (from the project root):

```sh
mkdir -p .claude/skills
ln -s /path/to/emil.js/skills/emiljs .claude/skills/emiljs
```

For every project:

```sh
ln -s /path/to/emil.js/skills/emiljs ~/.claude/skills/emiljs
```

The skill loads when you ask for work on an emil.js deck.

## Contents

- `SKILL.md`: when to use it, quick start, rules, and tables linking to every reference
- `references/`: one file per topic (syntax, frontmatter, CLI, layout, style tokens, code, accessibility, languages)
- `references/theme-vocabulary.md`: every class, variant and token, generated from the source. Do not edit by hand

See `../GENERATION.md` for how the pack is kept in sync.

To convert a Quarto revealjs deck, also install [`emiljs-from-quarto`](../emiljs-from-quarto/README.md).

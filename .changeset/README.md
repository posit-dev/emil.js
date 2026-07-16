# Changesets

This directory holds [changesets](https://github.com/changesets/changesets): each is a small markdown file describing a pending change and the semver bump it implies.

Versioning follows ROADMAP §5: **`@emiljs/contract` carries the meaningful version**, and renderers (`@emiljs/core`, `@emiljs/react`, ...) declare a supported contract range. Because dependents live in the same tree, a contract-breaking change and every dependent's adaptation land in one changeset / one PR rather than a fan-out of coordinated PRs.

The Quarto extension (`extensions/quarto-emiljs`) is not npm-published and is excluded via `ignore` in `config.json`.

Add a changeset with `pnpm changeset`.

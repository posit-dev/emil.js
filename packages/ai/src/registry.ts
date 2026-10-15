/**
 * The discovery surface for the framework: an agent or host lists the skills,
 * reads each description and input schema, and invokes one by name. The
 * Markdown-level counterpart for agents is the `skills/emiljs` pack.
 */
import { a11yRepair } from './skills/a11y-repair.js';
import { draftFromOutline } from './skills/draft.js';
import { reorderSlides } from './skills/reorder.js';
import { restyle } from './skills/restyle.js';
import { suggestLayout } from './skills/suggest-layout.js';
import { tightenOverflow } from './skills/tighten-overflow.js';
import { translate } from './skills/translate.js';
import type { Skill } from './skill.js';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AnySkill = Skill<any, unknown>;

export const skills: readonly AnySkill[] = [
  reorderSlides,
  a11yRepair,
  translate,
  draftFromOutline,
  restyle,
  tightenOverflow,
  suggestLayout,
];

export interface SkillInfo {
  name: string;
  description: string;
  inputSchema: object;
}

/** Name, description and input schema of every registered skill, for display or tool definitions. */
export function listSkills(): SkillInfo[] {
  return skills.map(({ name, description, inputSchema }) => ({
    name,
    description,
    inputSchema,
  }));
}

export function getSkill(name: string): AnySkill | undefined {
  return skills.find((s) => s.name === name);
}

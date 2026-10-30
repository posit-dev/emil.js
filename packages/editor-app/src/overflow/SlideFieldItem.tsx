/**
 * `SlidePropertyEditor`'s fields as items of the bar's left section, so each
 * one can move into the "..." menu on its own. Passed as its `fieldWrapper`;
 * the section's row comes from `BarTargetContext`.
 *
 * Order and priority follow the order the fields are shown in: the later one
 * moves into the menu first. A locked slide's fields are read-only, which the
 * editor's own `fieldset disabled` can no longer reach once a field is
 * rendered in the bar, so it is applied here.
 */
import type { FieldWrapper } from '@emiljs/editor';
import { BarItem } from './bar.js';

const FIELDS: Record<string, { order: number; keep: number }> = {
  class: { order: 1, keep: 50 },
  variant: { order: 2, keep: 45 },
  background: { order: 3, keep: 40 },
  logo: { order: 4, keep: 35 },
  style: { order: 5, keep: 30 },
};

export const SlideFieldItem: FieldWrapper = ({ id, disabled, children }) => {
  const { order, keep } = FIELDS[id] ?? { order: 9, keep: 1 };
  return (
    <BarItem id={`slide-${id}`} order={order} keep={keep}>
      <fieldset disabled={disabled} className="ed-fieldset">
        {children}
      </fieldset>
    </BarItem>
  );
};

/**
 * The top bar: three fixed sections so that selecting an element never moves
 * anything. The left section holds the styling controls, the middle one is
 * reserved for the contextual toolbar (empty, with a hint, when nothing is
 * selected), and the right one holds history, actions and the add menus. The
 * outer sections cannot grow into the middle one (see `.ed-menubar` in
 * `editor.css`), and when a section's items stop fitting the least important
 * ones move into its "..." menu (`overflow/bar.tsx`), so the bar works at any
 * window width.
 *
 * `leftRef` and `rightRef` give the sections' row elements: the portal targets
 * components join with `BarItem`. `contextRef` is where the contextual toolbar
 * portals, and that toolbar overflows on its own.
 */
import { useT } from './i18n.js';
import { BAR_ROWS, OverflowBar } from './overflow/bar.js';

export function MenuBar({
  leftRef,
  contextRef,
  rightRef,
}: {
  /** Row of the left section (global and slide style). */
  leftRef: React.Ref<HTMLDivElement>;
  /** Portal target for the contextual formatting toolbar (text/table/image controls). */
  contextRef?: React.Ref<HTMLDivElement>;
  /** Row of the right section (history, actions, view buttons, the add menus). */
  rightRef: React.Ref<HTMLDivElement>;
}): React.JSX.Element {
  const { t } = useT();
  return (
    <div role="group" aria-label={t('menubar.toolbar')} className="ed-menubar">
      <OverflowBar
        className="ed-menubar-section ed-menubar-left"
        role="group"
        aria-label={t('menubar.style')}
        moreLabel={t('menubar.moreStyle')}
        align="start"
        rows={BAR_ROWS}
        rowRef={leftRef as (el: HTMLDivElement | null) => void}
      />
      <div
        ref={contextRef}
        className="ed-menubar-section ed-menubar-context"
        data-hint={t('menubar.selectHint')}
      />
      <OverflowBar
        className="ed-menubar-section ed-menubar-right"
        role="group"
        aria-label={t('menubar.actions')}
        moreLabel={t('menubar.moreActions')}
        align="end"
        rows={BAR_ROWS}
        rowRef={rightRef as (el: HTMLDivElement | null) => void}
      />
    </div>
  );
}

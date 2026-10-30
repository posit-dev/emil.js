/**
 * The top bar: three fixed sections so that selecting an element never moves
 * anything. The left section holds the styling controls, the middle one is
 * reserved for the contextual toolbar (empty, with a hint, when nothing is
 * selected), and the right one holds history, actions and the add menus. The
 * outer sections cannot grow into the middle one (see `.ed-menubar` in
 * `editor.css`).
 */
export function MenuBar({
  leftRef,
  contextRef,
  historyRef,
  actionsRef,
  endRef,
  children,
}: {
  /** Portal target for the styling controls (global and slide style). */
  leftRef: React.Ref<HTMLDivElement>;
  /** Portal target for the contextual formatting toolbar (text/table/image controls). */
  contextRef?: React.Ref<HTMLDivElement>;
  /** Portal target for undo/redo controls (issue #130), first in the right section. */
  historyRef?: React.Ref<HTMLDivElement>;
  /** Portal target for selection actions (Deselect, Reset position), after the history controls. */
  actionsRef?: React.Ref<HTMLDivElement>;
  /** Portal target for the add menus (Add layout, Add element), last in the right section, after `children`. */
  endRef?: React.Ref<HTMLDivElement>;
  /** Rendered in the right section between the actions and the add menus. */
  children?: React.ReactNode;
}): React.JSX.Element {
  return (
    <div role="group" aria-label="Editor toolbar" className="ed-menubar">
      <div ref={leftRef} className="ed-menubar-section ed-menubar-left" />
      <div
        ref={contextRef}
        className="ed-menubar-section ed-menubar-context"
        data-hint="Select an element to format it"
      />
      <div className="ed-menubar-section ed-menubar-right">
        <div ref={historyRef} className="ed-menubar-group" />
        <div ref={actionsRef} className="ed-menubar-group" />
        {children}
        <div ref={endRef} className="ed-menubar-group" />
      </div>
    </div>
  );
}

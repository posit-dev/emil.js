export function MenuBar({
  navBarRef,
  historyRef,
  contextRef,
  endRef,
  children,
}: {
  navBarRef: React.Ref<HTMLDivElement>;
  /** Portal target for undo/redo controls (issue #130), rendered before `navBarRef`. */
  historyRef?: React.Ref<HTMLDivElement>;
  /** Portal target for the contextual formatting toolbar (text/table/image controls), rendered after `navBarRef` and before `children`. */
  contextRef?: React.Ref<HTMLDivElement>;
  /** Portal target for controls that belong at the far right of the bar (e.g. the "Add element" menu), rendered after `children`. */
  endRef?: React.Ref<HTMLDivElement>;
  children?: React.ReactNode;
}): React.JSX.Element {
  return (
    <div className="ed-menubar">
      <h1 className="ed-menubar-title">emil.js editor</h1>
      <div ref={historyRef} className="ed-menubar-group" />
      <div ref={navBarRef} className="ed-menubar-group" />
      <div ref={contextRef} className="ed-menubar-group" />
      {children}
      <div ref={endRef} className="ed-menubar-group ed-menubar-end" />
    </div>
  );
}

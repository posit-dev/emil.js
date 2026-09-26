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
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: '0.75rem',
        padding: '0.5rem 1rem',
        borderBottom: '1px solid #ddd',
        fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
      }}
    >
      <h1 style={{ fontSize: '1.1rem', margin: 0 }}>emil.js editor</h1>
      <div
        ref={historyRef}
        style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}
      />
      <div
        ref={navBarRef}
        style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}
      />
      <div
        ref={contextRef}
        style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}
      />
      {children}
      <div
        ref={endRef}
        style={{
          display: 'flex',
          gap: '0.5rem',
          alignItems: 'center',
          marginLeft: 'auto',
        }}
      />
    </div>
  );
}

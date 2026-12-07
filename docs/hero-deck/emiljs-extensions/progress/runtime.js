// A progress bar that fills over the autoplay interval and starts over each
// time the deck changes slide (the runtime's timer restarts then too). While
// the viewer has paused auto-advance, the bar freezes; on resume the timer
// starts a fresh interval, so the bar does too.
export default (deck, options) => {
  const seconds = options.seconds ?? 4;
  const root = document.querySelector('.emiljs');
  if (!root) return;
  const bar = document.createElement('div');
  bar.className = 'ext-progress-bar';
  bar.setAttribute('aria-hidden', 'true');
  bar.style.setProperty('--ext-progress-dur', seconds + 's');
  const fill = document.createElement('span');
  bar.appendChild(fill);
  root.appendChild(bar);

  const restart = () => {
    fill.style.animation = 'none';
    void fill.offsetWidth;
    fill.style.animation = '';
  };
  const onChange = () => {
    if (!bar.hasAttribute('data-paused')) restart();
  };
  deck.on('slidechange', onChange);

  // The runtime's own Pause / Play button is the source of truth for pausing.
  const toggle = document.querySelector('.emiljs-autoplay-toggle');
  let observer;
  if (toggle) {
    const sync = () => {
      const paused = /^Resume/.test(toggle.getAttribute('aria-label') || '');
      if (paused === bar.hasAttribute('data-paused')) return;
      if (paused) bar.setAttribute('data-paused', '');
      else {
        bar.removeAttribute('data-paused');
        restart();
      }
    };
    observer = new MutationObserver(sync);
    observer.observe(toggle, {
      attributes: true,
      attributeFilter: ['aria-label'],
    });
  }

  return () => {
    deck.off('slidechange', onChange);
    if (observer) observer.disconnect();
    bar.remove();
  };
};

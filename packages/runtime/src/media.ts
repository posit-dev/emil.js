/**
 * Heavy-media loading horizon (DESIGN 5.2), independent of the mounting window.
 * Media is authored deferred (`data-src` / `data-srcset`); this activates only
 * the media within `mediaDistance` steps of the current index, so a media-heavy
 * deck's first paint does not fetch everything.
 */
export function activateMedia(slide: HTMLElement): void {
  const media = slide.querySelectorAll<HTMLElement>(
    '[data-src], [data-srcset]',
  );
  for (const el of media) {
    const src = el.getAttribute('data-src');
    const srcset = el.getAttribute('data-srcset');
    if (src !== null) {
      el.setAttribute('src', src);
      el.removeAttribute('data-src');
    }
    if (srcset !== null) {
      el.setAttribute('srcset', srcset);
      el.removeAttribute('data-srcset');
    }
  }
}

/** Indices within the media horizon of `current`. */
export function mediaHorizon(
  current: number,
  total: number,
  mediaDistance: number,
): number[] {
  const out: number[] = [];
  for (let i = current - mediaDistance; i <= current + mediaDistance; i++) {
    if (i >= 0 && i < total) out.push(i);
  }
  return out;
}

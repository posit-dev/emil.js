/**
 * Video clips: the one behavior every deck ships. A step gate (SPEC A45) whose
 * `for` names a `<video>` plays a clip of it on that step:
 *
 *     <video id="demo" src="demo.mp4" muted playsinline></video>
 *
 *     ::: {.step for="#demo" data-step-start=2 data-step-end=6}
 *     :::
 *
 * `data-step-start` and `data-step-end` are seconds (start defaults to 0; with
 * no end the clip runs to the end of the video). Several gates can name one
 * video, each a clip of its own.
 *
 * It is a function of the step like any behavior, decided once per change in
 * `settle` from the latest-revealed gate of each video, so stepping back,
 * jumping and loading a link all land on the same picture:
 *
 * - no gate revealed yet: the video sits at its first frame, paused;
 * - the latest gate is `current`: the video sits at the clip's start, and plays
 *   to its end only on a forward press (never on a jump, a link, going back, or
 *   under reduced motion, where nothing starts by itself);
 * - the latest gate is `after`: the video sits at that clip's last frame.
 *
 * A video that no changed gate names is left alone, so a clip keeps playing
 * while the audience steps something else. Stopping at the clip's end is a
 * runtime-owned timer, so a change of mind cancels it (the old extension kept
 * one shared stop timer, which a second video or a fast step would clobber).
 */
import type {
  StepBehavior,
  StepBehaviorMember,
  StepMemberView,
} from '../steps/types.js';

const isVideo = (el: Element | null): el is HTMLVideoElement =>
  el?.tagName === 'VIDEO';

/** A non-negative number of seconds from a payload value, or undefined. */
function seconds(value: string | undefined): number | undefined {
  if (value == null || value.trim() === '') return undefined;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : undefined;
}

function clipOf(member: StepBehaviorMember): { start: number; end?: number } {
  const start = seconds(member.payload.start) ?? 0;
  const end = seconds(member.payload.end);
  return { start, end: end != null && end > start ? end : undefined };
}

function seek(video: HTMLVideoElement, time: number): void {
  try {
    video.currentTime = time;
  } catch {
    // Metadata not loaded yet: the browser throws on some engines.
  }
}

export const videoClips: StepBehavior = {
  match: '[data-step-for]',

  // Leaving the slide (or destroying the deck) must not leave a clip playing.
  prepare(member) {
    const video = member.target;
    return () => {
      if (isVideo(video)) video.pause();
    };
  },

  // Every gate is a member, but what a video shows depends on all the gates
  // that name it, so the work is in `settle`.
  apply() {},

  settle(change, members, ctx) {
    const touched = new Set([
      ...change.shown.map((m) => m.el),
      ...change.hidden.map((m) => m.el),
    ]);
    const byVideo = new Map<HTMLVideoElement, StepMemberView[]>();
    for (const m of members) {
      if (!isVideo(m.target)) continue;
      const gates = byVideo.get(m.target) ?? [];
      gates.push(m);
      byVideo.set(m.target, gates);
    }

    for (const [video, gates] of byVideo) {
      // The latest-revealed gate decides: highest step, later in the document on a tie.
      const revealed = gates.filter((g) => g.state !== 'before');
      const owner = revealed.reduce<StepMemberView | undefined>(
        (best, g) => (!best || g.start >= best.start ? g : best),
        undefined,
      );

      // Only videos a changed gate names, unless the whole slide was just applied.
      const affected =
        change.cause !== 'step' || gates.some((g) => touched.has(g.el));
      if (!affected) {
        // Leave it playing, even once its step has gone by: moving on does not
        // cut a clip short. This pass superseded the group's timers, though, so
        // a clip that is still running gets its stop timer back, for what is left.
        const clip = owner ? clipOf(owner) : undefined;
        if (clip?.end != null && !video.paused) {
          const left = Math.max(0, clip.end - video.currentTime);
          ctx.after(left * 1000, () => video.pause());
        }
        continue;
      }

      video.pause();
      if (!owner) {
        seek(video, 0);
        continue;
      }
      const { start, end } = clipOf(owner);
      if (owner.state === 'after') {
        seek(video, end ?? video.duration ?? start);
        continue;
      }
      seek(video, start);
      const pressedForward =
        change.cause === 'step' &&
        change.direction === 'forward' &&
        !ctx.instant &&
        change.shown.some((m) => m.el === owner.el);
      if (!pressedForward) continue;
      void video.play()?.catch(() => {
        // Autoplay was refused: the viewer can use the video's own controls.
      });
      if (end != null) {
        ctx.after((end - start) * 1000, () => video.pause());
      }
    }
  },
};

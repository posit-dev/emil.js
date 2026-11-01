// A step counter, as a runtime half. It counts the revealed `.counted` steps
// of a slide and writes "Step 2 of 3" into the slide's `[data-step-counter]`.
//
// The state is an absolute function of the step: `apply` stamps each member from
// the `state` it is given, and `settle` derives the count from every member's
// state at that step, never from a counter it kept. So stepping fast, away and
// back, or jumping straight there all end in the same DOM (test/converge.test.ts).
export default (deck, options) => {
  const label = options.label ?? 'Step';
  deck.steps.define({
    match: '.counted',
    apply(member, state) {
      member.el.setAttribute('data-counted', state);
    },
    settle(change, members) {
      const shown = members.filter((m) => m.state !== 'before').length;
      const el = change.slide.querySelector('[data-step-counter]');
      if (el) el.textContent = `${label} ${shown} of ${members.length}`;
    },
  });
};

export default (deck) => {
  deck.steps.define({
    match: '.count-up',
    apply(member, state, ctx) {
      member.el.textContent = String(ctx.local * 10);
    },
  });
};

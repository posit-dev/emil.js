export default (deck) => {
  deck.steps.define({
    match: '.slide-in',
    apply(member, state, ctx) {
      ctx.animate(
        member.el,
        [
          { transform: 'translateX(-2em)', opacity: 0 },
          { transform: 'none', opacity: 1 },
        ],
        { duration: 300 },
      );
    },
  });
};

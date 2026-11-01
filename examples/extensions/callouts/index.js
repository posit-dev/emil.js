// The extension's manifest. There is no code in it: the stylesheet is the sibling
// file `style.css` and the layout skeleton is `template.md` (the folder form), and
// the vocabulary names what the deck may use, so the schema, the editor's
// completion and the class lint accept it.
export default {
  name: 'callouts',
  apiVersion: 1,
  vocabulary: {
    classes: ['callout', 'callout-warning'],
    layouts: ['Callout'],
  },
};

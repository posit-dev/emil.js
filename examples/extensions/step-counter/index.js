// The extension's manifest. Its runtime half is the sibling file `runtime.js`,
// which the loader fills into `runtime.code` (the folder form).
export default {
  name: 'step-counter',
  apiVersion: 1,
  optionsSchema: {
    type: 'object',
    additionalProperties: false,
    properties: {
      label: { type: 'string', description: 'The word before the count.' },
    },
  },
  // The build half emits nothing: the counter's element is in the deck's own
  // Markdown, and reads fine without the script (enhancement only).
  runtime: { enhancement: true },
};

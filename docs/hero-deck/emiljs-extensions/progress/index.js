// Shows how long until an auto-advancing deck moves on. Runtime half only.
export default {
  name: 'progress',
  apiVersion: 1,
  optionsSchema: {
    type: 'object',
    additionalProperties: false,
    properties: {
      seconds: {
        type: 'number',
        description: 'The autoplay interval, in seconds.',
      },
    },
  },
  runtime: { enhancement: true },
};

// Build-time-only specifiers resolved by scripts/build-embed.mjs.
declare module 'emiljs-text:*' {
  const text: string;
  export default text;
}
declare module 'emiljs-binary:*' {
  const bytes: Uint8Array;
  export default bytes;
}

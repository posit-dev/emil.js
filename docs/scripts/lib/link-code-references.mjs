// Hover auto-links for code on the docs site. Inside <code>, `emiljs <command>`
// links the command to the CLI reference and the flags after it to their option
// rows; inside a YAML code block, a frontmatter key links to its row on the
// frontmatter reference. Pure string rewriting over Quarto's rendered HTML, so a
// Quarto upgrade that changes the highlighter's markup fails the unit test
// (packages/cli/test/link-code-references.test.ts) instead of silently dropping links.
//
// Only ids that exist on the target page are linked. An element (or ancestor)
// with a `data-no-link` attribute is left alone.

const VOID = new Set([
  'area',
  'base',
  'br',
  'col',
  'embed',
  'hr',
  'img',
  'input',
  'link',
  'meta',
  'source',
  'track',
  'wbr',
]);
const SKIP = new Set(['script', 'style', 'title']);

/**
 * @param {string} html a rendered page
 * @param {{ cliIds: Set<string>, commands: Set<string>, keys: { document: Set<string>, slide: Set<string> }, root: string }} refs
 *   `cliIds`: row ids on the CLI page; `commands`: command names; `keys`: schema keys; `root`: path from this page to the site root, e.g. `../`
 */
export function linkCodeReferences(html, refs) {
  const cliHref = (id) => `${refs.root}reference/cli.html#${id}`;
  const keyHref = (scope, key) =>
    `${refs.root}reference/frontmatter.html#${scope}-${key}`;

  const stack = [];
  const state = {
    cmd: null,
    pending: false,
    scope: 'document',
    keySpan: false,
  };
  const parts = html.split(/(<[^>]*>)/);

  const ctx = () => {
    let code = false,
      yaml = false,
      a = false,
      skip = false,
      noLink = false;
    for (const el of stack) {
      if (el.name === 'code' || el.name === 'pre') {
        code = true;
        if (el.yaml) yaml = true;
      }
      if (el.name === 'a') a = true;
      if (SKIP.has(el.name)) skip = true;
      if (el.noLink) noLink = true;
    }
    return { code, yaml, a, skip, noLink };
  };

  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
    if (part.startsWith('<')) {
      if (part.startsWith('<!') || part.startsWith('<?')) continue;
      const close = /^<\/([a-zA-Z][\w-]*)/.exec(part);
      if (close) {
        const name = close[1].toLowerCase();
        for (let k = stack.length - 1; k >= 0; k--) {
          if (stack[k].name === name) {
            stack.length = k;
            break;
          }
        }
        state.keySpan = false;
        continue;
      }
      const open = /^<([a-zA-Z][\w-]*)/.exec(part);
      if (!open) continue;
      const name = open[1].toLowerCase();
      if (VOID.has(name) || part.endsWith('/>')) continue;
      const el = { name, noLink: /\sdata-no-link(\s|=|>|\/)/.test(part) };
      if (name === 'code' || name === 'pre') {
        el.yaml = /class="[^"]*\byaml\b/.test(part);
        state.scope = 'document';
      }
      // A YAML key is `fu` in Quarto's highlighter and `c-k` in hand-written <pre> samples.
      if (
        name === 'span' &&
        ((/class="fu"/.test(part) && stack.some((e) => e.yaml)) ||
          /class="c-k"/.test(part))
      )
        state.keySpan = true;
      stack.push(el);
      continue;
    }
    if (!part) continue;
    const c = ctx();
    if (!c.code || c.a || c.skip || c.noLink) {
      state.keySpan = false;
      continue;
    }
    if (part.trim() === '***') state.scope = 'slide';
    parts[i] = state.keySpan
      ? linkYamlText(part, state, refs, keyHref)
      : linkShellText(part, state, refs, cliHref);
    state.keySpan = false;
  }
  return parts.join('');
}

const TOKEN =
  /(?<![\w-])(emiljs)(?![\w-])|(?<![\w-])(--[a-z][a-z0-9-]*)|(?<![\w-])([a-z][a-z0-9-]*)(?![\w-])/g;

function linkShellText(text, state, refs, cliHref) {
  return text
    .split(/(\n)/)
    .map((chunk) => {
      if (chunk === '\n') {
        state.cmd = null;
        state.pending = false;
        return chunk;
      }
      let out = '';
      let last = 0;
      for (const m of chunk.matchAll(TOKEN)) {
        const gap = chunk.slice(last, m.index);
        if (/\S/.test(gap)) state.pending = false;
        out += gap;
        last = m.index + m[0].length;
        if (m[1]) {
          state.pending = true;
          state.cmd = null;
          out += m[0];
        } else if (state.pending && m[3] && refs.commands.has(m[3])) {
          state.pending = false;
          state.cmd = m[3];
          out += `<a class="cmdlink" href="${cliHref(m[3])}" title="emiljs ${m[3]}: CLI reference">${m[3]}</a>`;
        } else if (m[2] && state.cmd) {
          const flag = m[2].slice(2);
          const id = [`${state.cmd}-${flag}`, `global-${flag}`].find((x) =>
            refs.cliIds.has(x),
          );
          out += id
            ? `<a class="flaglink" href="${cliHref(id)}" title="${m[2]}: CLI reference">${m[2]}</a>`
            : m[0];
        } else {
          state.pending = false;
          out += m[0];
        }
      }
      const tail = chunk.slice(last);
      if (/\S/.test(tail)) state.pending = false;
      return out + tail;
    })
    .join('');
}

function linkYamlText(text, state, refs, keyHref) {
  const key = text.trim();
  if (!/^[a-z][\w-]*$/.test(key)) return text;
  const inDoc = refs.keys.document.has(key);
  const inSlide = refs.keys.slide.has(key);
  const scope =
    inDoc && inSlide
      ? state.scope
      : inDoc
        ? 'document'
        : inSlide
          ? 'slide'
          : null;
  if (!scope) return text;
  return text.replace(
    key,
    `<a class="keylink" href="${keyHref(scope, key)}" title="${key}: frontmatter reference">${key}</a>`,
  );
}

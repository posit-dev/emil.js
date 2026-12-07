-- {{< deck-live deck="first" title="..." label="..." >}}
--
-- Embeds a built deck from docs/examples/decks/<deck>/index.html in a window-style
-- frame (title bar with a "Live deck" label and a hint to click and use the arrow
-- keys). Styles are `.deck-live*` in docs/theme.scss. The deck itself must be listed
-- in scripts/build-example-decks.mjs, which builds it before render.
--
--   deck   (required) the deck's name under examples/decks/
--   title  accessible title for the iframe (default: "A live emil.js deck")
--   label  text after "Live deck" in the title bar (default: none)
--   hint   right-aligned hint (default: "Click the slide, then use the arrow keys")
--   ratio  frame aspect ratio, e.g. "4/3" (default: 16/9, from theme.scss)
--   width  maximum frame width, e.g. "22rem" (default: the full column)

local function esc(s)
  return (s:gsub('&', '&amp;'):gsub('<', '&lt;'):gsub('>', '&gt;'):gsub('"', '&quot;'))
end

return {
  ['deck-live'] = function(args, kwargs, meta)
    local deck = pandoc.utils.stringify(kwargs['deck'] or '')
    if deck == '' then
      error('deck-live: the `deck` argument is required, e.g. {{< deck-live deck="first" >}}')
    end
    local function opt(name, default)
      local v = pandoc.utils.stringify(kwargs[name] or '')
      if v == '' then return default end
      return v
    end
    local title = opt('title', 'A live emil.js deck')
    local label = opt('label', '')
    local hint = 'Click the slide, then use the arrow keys'
    if kwargs['hint'] ~= nil then hint = pandoc.utils.stringify(kwargs['hint']) end
    -- Frame shape: `ratio` ("4/3") sets the iframe's aspect ratio and `width`
    -- ("20rem") caps the frame's width, so a page can show a deck at another
    -- canvas shape or at a narrow size.
    local ratio = opt('ratio', '')
    local width = opt('width', '')
    local fig_style = ''
    if width ~= '' then
      fig_style = ' style="max-width:' .. esc(width) .. ';margin-inline:auto"'
    end
    local ifr_style = ''
    if ratio ~= '' then
      ifr_style = ' style="aspect-ratio:' .. esc(ratio) .. '"'
    end
    local root = quarto.project.offset or '.'
    local label_html = '<b>Live deck</b>'
    if label ~= '' then label_html = label_html .. ' ' .. esc(label) end

    return pandoc.RawBlock('html', table.concat({
      '<figure class="deck-live"' .. fig_style .. '>',
      '<figcaption class="deck-live-bar">',
      '<span class="deck-live-dots" aria-hidden="true"><i></i><i></i><i></i></span>',
      '<span class="deck-live-label">' .. label_html .. '</span>',
      '<span class="deck-live-hint">' .. esc(hint) .. '</span>',
      '</figcaption>',
      '<iframe src="' .. root .. '/examples/decks/' .. esc(deck) .. '/index.html" title="' .. esc(title) .. '" loading="lazy"' .. ifr_style .. '></iframe>',
      '</figure>',
    }, '\n'))
  end,

  -- {{< editor-live title="..." ratio="16/10" >}}
  --
  -- Embeds the real editor (built by scripts/build-editor-embed.mjs into
  -- examples/editor/) in the same window-style frame. Options: `title`, `hint`,
  -- `ratio` (default 16/10).
  ['editor-live'] = function(args, kwargs, meta)
    local function opt(name, default)
      local v = pandoc.utils.stringify(kwargs[name] or '')
      if v == '' then return default end
      return v
    end
    local title = opt('title', 'The emil.js editor, running live')
    local hint = opt('hint', 'Click a block to select it, double-click to edit its text')
    local ratio = opt('ratio', '16/10')
    local root = quarto.project.offset or '.'
    return pandoc.RawBlock('html', table.concat({
      '<figure class="deck-live editor-live">',
      '<figcaption class="deck-live-bar">',
      '<span class="deck-live-dots" aria-hidden="true"><i></i><i></i><i></i></span>',
      '<span class="deck-live-label"><b>Live editor</b></span>',
      '<span class="deck-live-hint">' .. esc(hint) .. '</span>',
      '</figcaption>',
      '<iframe src="' .. root .. '/examples/editor/index.html" title="' .. esc(title) .. '" loading="lazy" style="aspect-ratio:' .. esc(ratio) .. '"></iframe>',
      '</figure>',
    }, '\n'))
  end
}

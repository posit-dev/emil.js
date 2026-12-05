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
    local hint = opt('hint', 'Click the slide, then use the arrow keys')
    local root = quarto.project.offset or '.'
    local label_html = '<b>Live deck</b>'
    if label ~= '' then label_html = label_html .. ' ' .. esc(label) end

    return pandoc.RawBlock('html', table.concat({
      '<figure class="deck-live">',
      '<figcaption class="deck-live-bar">',
      '<span class="deck-live-dots" aria-hidden="true"><i></i><i></i><i></i></span>',
      '<span class="deck-live-label">' .. label_html .. '</span>',
      '<span class="deck-live-hint">' .. esc(hint) .. '</span>',
      '</figcaption>',
      '<iframe src="' .. root .. '/examples/decks/' .. esc(deck) .. '/index.html" title="' .. esc(title) .. '" loading="lazy"></iframe>',
      '</figure>',
    }, '\n'))
  end
}

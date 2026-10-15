# Free positioning

For exact placement on a free-form slide. Attributes go on a fenced div (or directly on a heading, paragraph or image) and are measured in percent of the slide canvas, so placement is identical at every viewport and in print. A block with none of these attributes keeps normal flow layout.

```md
::: {left=5 top=15 width=40 height=30}
Positioned text block.
:::

::: {left=55 top=55 width=40 height=30 rotate=-12}
![A wide vista, rotated](assets/city.svg)
:::
```

| Attribute | Value | Notes |
|-----------|-------|-------|
| `left`, `top` | number, at most 100 | Position of the near edge. Negative values bleed off the top or left |
| `width`, `height` | 0 to 100 | Size |
| `rotate` | degrees, any number | Pivots around the block's center |
| `opacity` | 0 to 1 | Unitless |
| `flip` | `horizontal`, `vertical`, `both` | Mirrors the block |
| `crop` | `left,top,right,bottom` | Image only. Four inset percentages, e.g. `crop=25,0,25,0`. `left+right` and `top+bottom` must each stay below 100 |

Out-of-range values (a `width` of 120, an `opacity` of 2, a bad `flip`) fail the build.

Each axis is optional. An omitted axis keeps its normal in-flow value.

## Guidance

- Do not mix positioned and in-flow blocks carelessly: positioned blocks leave the flow and can overlap it
- Use `.columns` for ordinary two-up layouts: [layout-columns-rows](layout-columns-rows.md)
- A positioned image keeps its alt text like any other image
- `locked=true` is an editor-only hint and has no rendered effect

# Columns and rows

Built from fenced divs and the bundled classes `columns`, `column`, `rows`, `row`. No JavaScript is involved.

## Columns

```md
:::: {.columns}
::: {.column}
Left column, ordinary prose.
:::

::: {.column width=30}
Right column, narrower via `width`.
:::
::::
```

- `.columns` is a horizontal flex container; each `.column` shares space equally
- `width=N` on a column fixes its size to N percent; unsized columns split the rest equally
- The outer fence needs more colons than the inner ones

## Rows

```md
:::: {.rows}
::: {.row}
Top
:::

::: {.row width=30}
Bottom, smaller
:::
::::
```

`.rows` is the vertical counterpart. There is no `height` attribute for rows: the one `width` attribute drives whichever axis the container splits, so a `.row` with `width=30` takes 30 percent of the height. `.rows` fills the slide height.

## Nesting

Either can nest inside the other's child for a grid:

```md
:::::: {.rows}
::::: {.row}
Header strip
:::::

::::: {.row}
:::: {.columns}
::: {.column}
Left
:::

::: {.column}
Right
:::
::::
:::::
::::::
```

Use one more colon for each level of nesting. Pair this with `variant: two-col` for the header and padding treatment.

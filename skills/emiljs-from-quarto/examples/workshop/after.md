---
title: "4 - Evaluating models"
defaults:
  slide-number: true
  footer: "https://workshops.tidymodels.org"
---

---
variant: title
---

# 4 - Evaluating models

Introduction to tidymodels

Workshop team

***

---
variant: section
style:
  bg: "#1e3a2f"
  fg: "#ffffff"
---

# Part 1: Predictions

***

## Looking at predictions

```r
augment(forested_fit, new_data = forested_train)
```

<!-- TODO(convert): CHUNK_OUTPUT_MISSING chunk "forested-fit-augment": output not captured -->

***

## Confusion matrix

<!-- TODO(convert): INLINE_CODE_REMOVED `r hexes("yardstick")` removed from the heading -->

![](images/matrix.svg)

<!-- TODO(convert): ALT_TEXT_MISSING images/matrix.svg has no alt text -->

***

## Metrics for model performance

<!-- TODO(convert): INLINE_CODE_REMOVED `r hexes("yardstick")` removed from the heading -->

:::: {.columns}
::: {.column width=60}
```r
augment(forested_fit, new_data = forested_train) |>
  accuracy(truth = forested, estimate = .pred_class)
```

<!-- TODO(convert): LINE_HIGHLIGHT chunk "acc": code-line-numbers "2" not supported -->
<!-- TODO(convert): CHUNK_OUTPUT_MISSING chunk "acc": output not captured -->
:::

::: {.column width=40}
![Accuracy counts the share of correct predictions.](images/matrix.svg)

Accuracy counts the share of correct predictions. {.caption}
:::
::::

***

## Dangers of accuracy

- Imbalanced data can inflate accuracy {.fragment}
- Always predicting "Yes" can still score well {.fragment}
- Check sensitivity and specificity too {.fragment}

::: {.fragment}
Combine several metrics with `metric_set()`.^1^
:::

::: {.aside}
1. See the yardstick documentation for the full list.
:::

::: notes
Pause after the second bullet and ask what they would check next.
:::

***

::: {left=86.7 top=6.9 width=9.4}
![](images/matrix.svg)
:::

<!-- TODO(convert): ALT_TEXT_MISSING images/matrix.svg (corner logo) has no alt text -->

A slide with no title and a logo in the corner.

***

---
hidden: true
---

## Parked slide

Not shown while presenting.

***

---
background: url(images/matrix.svg)
background-size: cover
---

## Full-bleed background

::: {.callout-tip}
## Tip
Callouts need no changes.
:::

***

## Long list

Plenty of text that would scroll in reveal.js.

<!-- TODO(convert): SCROLLABLE slide was `.scrollable`: split it or shorten it -->

***

---
class: center
footer: "Footer for this slide only"
---

## Footer override

This line fades in later. {.fragment data-fragment-index="2"}

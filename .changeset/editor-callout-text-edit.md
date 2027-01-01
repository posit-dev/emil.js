---
'@emiljs/editor': patch
---

Fix editing the text of a callout in place (#609): it no longer writes the opening fence line twice, and the body block under the pointer is edited directly instead of the callout's raw source. The doubled fence is also fixed for every other fenced div edited as raw source, and leaving such an edit without a change restores the rendered content.

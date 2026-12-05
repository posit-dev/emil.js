---
title: Aliasing a fence name
lang: en
extensions:
  - name: shiki
    options:
      aliases:
        nodejs: javascript
---

## A fence named nodejs

```nodejs
async function fetchUser(id) {
  const res = await fetch(`/api/users/${id}`);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}
```

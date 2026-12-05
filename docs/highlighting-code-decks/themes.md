---
title: Choosing the themes
lang: en
extensions:
  - name: shiki
    options:
      themes:
        light: vitesse-light
        dark: vitesse-dark
---

## vitesse-light and vitesse-dark

```js
async function fetchUser(id) {
  const res = await fetch(`/api/users/${id}`);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}
```

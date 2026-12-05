---
title: Code on a dark slide
lang: en
theme: dark
---

## Code on a dark slide

```js
async function fetchUser(id) {
  const res = await fetch(`/api/users/${id}`);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}
```

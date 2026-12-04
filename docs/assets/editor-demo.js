(function () {
  var ed = document.getElementById('ed-demo');
  if (!ed) return;
  var $ = function (q) {
    return ed.querySelector(q);
  };
  var host = $('[data-cv]'),
    film = $('[data-film]'),
    srcEl = $('[data-src]'),
    srcTitle = $('[data-src-title]');
  var fields = {};
  ['x', 'y', 'w', 'h', 'rot'].forEach(function (f) {
    fields[f] = $('[data-f="' + f + '"]');
  });
  var LIM = {
    x: [0, 100],
    y: [0, 100],
    w: [5, 100],
    h: [4, 100],
    rot: [0, 359],
  };
  var variantSel = $('[data-p="variant"]'),
    ptitle = $('[data-ptitle]');
  var btn = {
    undo: $('[data-act=undo]'),
    redo: $('[data-act=redo]'),
    reset: $('[data-act=reset]'),
    del: $('[data-act=delete]'),
  };
  var TYPE = {
    h1: 'Heading 1',
    h2: 'Heading 2',
    p: 'Paragraph',
    ul: 'List',
    img: 'Image',
  };
  var uid = 0;

  function mk(t, x, y, w, h, extra) {
    var b = {
      id: 'b' + ++uid,
      t: t,
      x: x,
      y: y,
      w: w,
      h: h,
      rot: 0,
      pos: false,
      d: [x, y, w, h],
    };
    for (var k in extra) b[k] = extra[k];
    return b;
  }
  function initial() {
    return [
      {
        variant: 'title',
        blocks: [
          mk('h1', 8, 30, 84, 18, { text: 'Quarterly results' }),
          mk('p', 8, 52, 60, 10, { text: 'Acme, Q3 2026' }),
        ],
      },
      {
        variant: 'content',
        blocks: [
          mk('h2', 8, 9, 84, 14, { text: 'Highlights' }),
          mk('ul', 8, 28, 46, 40, {
            items: ['Revenue up 12%', 'Churn down to 2.1%', 'Two new regions'],
          }),
          mk('img', 60, 28, 32, 44, { alt: 'Revenue by quarter' }),
        ],
      },
      {
        variant: 'statement',
        blocks: [
          mk('h2', 10, 28, 80, 40, {
            text: 'Churn is the lowest it has been.',
          }),
        ],
      },
      {
        variant: 'section',
        blocks: [mk('h2', 8, 36, 84, 20, { text: 'Next steps' })],
      },
    ];
  }

  var slides = initial(),
    cur = 0,
    sel = null,
    editing = null;
  var hist = [],
    fut = [],
    last = {},
    dirty = false,
    cvEl = null;

  function clamp(v, a, b) {
    return Math.max(a, Math.min(b, v));
  }
  function esc(t) {
    return String(t)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }
  function getBlock(id) {
    var bl = slides[cur].blocks;
    for (var i = 0; i < bl.length; i++) if (bl[i].id === id) return bl[i];
    return null;
  }
  function getSel() {
    return sel ? getBlock(sel) : null;
  }
  function blockEl(id) {
    return cvEl && cvEl.querySelector('.blk[data-id="' + id + '"]');
  }

  /* ---- history ---- */
  function snapshot() {
    hist.push(JSON.stringify(slides));
    if (hist.length > 100) hist.shift();
    fut = [];
    updateBtns();
  }
  function restore(json) {
    slides = JSON.parse(json);
    if (sel && !getBlock(sel)) sel = null;
    refreshAll();
  }
  function undo() {
    if (!hist.length) return;
    fut.push(JSON.stringify(slides));
    restore(hist.pop());
  }
  function redo() {
    if (!fut.length) return;
    hist.push(JSON.stringify(slides));
    restore(fut.pop());
  }
  function updateBtns() {
    btn.undo.disabled = !hist.length;
    btn.redo.disabled = !fut.length;
  }

  /* ---- slide drawing ---- */
  function place(d, b) {
    d.style.left = b.x + '%';
    d.style.top = b.y + '%';
    d.style.width = b.w + '%';
    d.style.height = b.h + '%';
    d.style.transform = b.rot ? 'rotate(' + b.rot + 'deg)' : '';
  }
  function figure(b) {
    var w = document.createElement('div');
    w.innerHTML =
      '<svg class="fig" viewBox="0 0 100 60" preserveAspectRatio="none" role="img">' +
      '<rect x="6" y="34" width="16" height="22" fill="#ffdf00"/><rect x="28" y="24" width="16" height="32" fill="#ff91af"/>' +
      '<rect x="50" y="28" width="16" height="28" fill="#ffdf00"/><rect x="72" y="8" width="16" height="48" fill="#ff91af"/>' +
      '<path d="M2 57h96" stroke="currentColor" stroke-width="1.2"/></svg>';
    var svg = w.firstChild;
    svg.setAttribute('aria-label', b.alt);
    return svg;
  }
  function short(b) {
    var t = b.text || (b.items || []).join(', ') || b.alt || '';
    return t.length > 40 ? t.slice(0, 40) + '...' : t;
  }
  function addHandles(d) {
    var r = document.createElement('span');
    r.className = 'h-rot';
    r.setAttribute('aria-hidden', 'true');
    var s = document.createElement('span');
    s.className = 'h-se';
    s.setAttribute('aria-hidden', 'true');
    d.appendChild(r);
    d.appendChild(s);
  }
  function buildSlide(slide, el, live) {
    el.setAttribute('data-variant', slide.variant);
    el.textContent = '';
    slide.blocks.forEach(function (b) {
      var d = document.createElement('div');
      d.className = 'blk' + (live && b.id === sel ? ' sel' : '');
      d.setAttribute('data-id', b.id);
      place(d, b);
      var n;
      if (b.t === 'h1' || b.t === 'h2' || b.t === 'p') {
        n = document.createElement(b.t);
        n.textContent = b.text;
        n.className = 't';
      } else if (b.t === 'ul') {
        n = document.createElement('ul');
        n.className = 't';
        b.items.forEach(function (t) {
          var li = document.createElement('li');
          li.textContent = t;
          n.appendChild(li);
        });
      } else {
        n = figure(b);
      }
      d.appendChild(n);
      if (live) {
        d.tabIndex = 0;
        d.setAttribute('role', 'group');
        d.setAttribute('aria-label', TYPE[b.t] + ': ' + short(b));
        if (b.id === sel) addHandles(d);
      }
      el.appendChild(d);
    });
  }
  function renderCanvas() {
    cvEl = document.createElement('div');
    cvEl.className = 'cv live';
    buildSlide(slides[cur], cvEl, true);
    host.textContent = '';
    host.appendChild(cvEl);
  }
  function buildThumbs() {
    film.textContent = '';
    slides.forEach(function (s, i) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'thumb';
      b.setAttribute('aria-label', 'Slide ' + (i + 1));
      var cv = document.createElement('div');
      cv.className = 'cv';
      b.appendChild(cv);
      b.addEventListener('click', function () {
        if (editing) stopEdit();
        cur = i;
        sel = null;
        refreshAll();
      });
      film.appendChild(b);
    });
  }
  function renderThumb(i) {
    var b = film.children[i];
    if (!b) return;
    buildSlide(slides[i], b.querySelector('.cv'), false);
    b.classList.toggle('on', i === cur);
    b.setAttribute('aria-current', i === cur ? 'true' : 'false');
  }
  function renderThumbs() {
    for (var i = 0; i < slides.length; i++) renderThumb(i);
  }

  /* ---- properties ---- */
  function renderProps() {
    variantSel.value = slides[cur].variant;
    var b = getSel();
    ptitle.textContent = b
      ? TYPE[b.t] + (b.pos ? ' (positioned)' : ' (in flow)')
      : 'Nothing selected. Click a block.';
    ['x', 'y', 'w', 'h', 'rot'].forEach(function (f) {
      fields[f].disabled = !b;
      if (fields[f] !== document.activeElement) fields[f].value = b ? b[f] : '';
    });
    btn.reset.disabled = !b || !b.pos;
    btn.del.disabled = !b;
  }

  /* ---- markdown source ---- */
  function blockMd(b) {
    if (b.t === 'h1') return ['# ' + (b.text || '')];
    if (b.t === 'h2') return ['## ' + (b.text || '')];
    if (b.t === 'p') return [b.text || ''];
    if (b.t === 'ul')
      return b.items.filter(Boolean).map(function (t) {
        return '- ' + t;
      });
    return ['![' + b.alt + '](chart.png)'];
  }
  function ser(slide) {
    var out = [];
    if (slide.variant !== 'content')
      out.push('---', 'variant: ' + slide.variant, '---', '');
    slide.blocks.forEach(function (b) {
      var md = blockMd(b);
      if (b.pos) {
        var a = ['left=' + b.x, 'top=' + b.y, 'width=' + b.w, 'height=' + b.h];
        if (b.rot) a.push('rotate=' + b.rot);
        out.push('::: {' + a.join(' ') + '}');
        md.forEach(function (l) {
          out.push(l);
        });
        out.push(':::');
      } else
        md.forEach(function (l) {
          out.push(l);
        });
      out.push('');
    });
    while (out.length && out[out.length - 1] === '') out.pop();
    return out;
  }
  function hl(l, st) {
    if (l === '---') {
      st.fm = !st.fm;
      return '<span class="c-m">---</span>';
    }
    if (st.fm) {
      var m = /^([\w-]+):(.*)$/.exec(l);
      if (m)
        return (
          '<span class="c-k"><a class="keylink" href="docs-frontmatter.html#slide-' +
          esc(m[1]) +
          '" title="' +
          esc(m[1]) +
          ': frontmatter reference">' +
          esc(m[1]) +
          '</a></span>:' +
          esc(m[2])
        );
    }
    if (l.indexOf(':::') === 0)
      return '<span class="c-s">' + esc(l) + '</span>';
    if (/^#{1,6} /.test(l)) return '<span class="c-p">' + esc(l) + '</span>';
    return esc(l);
  }
  function renderSrc(diff) {
    var lines = ser(slides[cur]),
      cnt = {},
      st = { fm: false },
      html = '';
    (last[cur] || []).forEach(function (l) {
      cnt[l] = (cnt[l] || 0) + 1;
    });
    lines.forEach(function (l) {
      var chg = false;
      if (diff) {
        if (cnt[l] > 0) cnt[l]--;
        else chg = true;
      }
      html +=
        '<span class="ln' + (chg ? ' chg' : '') + '">' + hl(l, st) + '</span>';
    });
    srcEl.innerHTML = html;
    srcTitle.textContent =
      'talk.md  ·  slide ' + (cur + 1) + ' of ' + slides.length;
    last[cur] = lines;
  }
  function primeLast() {
    last = {};
    slides.forEach(function (s, i) {
      last[i] = ser(s);
    });
  }

  function refreshAll() {
    renderCanvas();
    renderThumbs();
    renderProps();
    primeLast();
    renderSrc(false);
    updateBtns();
    if (sel) {
      var d = blockEl(sel);
      if (d) d.focus({ preventScroll: true });
    }
  }
  function syncLive(b) {
    var d = blockEl(b.id);
    if (d) place(d, b);
    renderThumb(cur);
    renderProps();
    renderSrc(true);
  }

  /* ---- selection ---- */
  function setSel(id, focus) {
    if (sel === id) {
      if (focus && id) {
        var same = blockEl(id);
        if (same) same.focus({ preventScroll: true });
      }
      return;
    }
    var old = sel && blockEl(sel);
    if (old) {
      old.classList.remove('sel');
      var hs = old.querySelectorAll('.h-se, .h-rot');
      for (var i = 0; i < hs.length; i++) hs[i].remove();
    }
    sel = id;
    var d = id && blockEl(id);
    if (d) {
      d.classList.add('sel');
      addHandles(d);
      if (focus) d.focus({ preventScroll: true });
    }
    renderProps();
  }

  /* ---- gestures ---- */
  function startGesture(mode, e, b, d) {
    var rect = cvEl.getBoundingClientRect();
    var s0 = { x: b.x, y: b.y, w: b.w, h: b.h };
    var px = e.clientX,
      py = e.clientY,
      moved = false;
    var br = d.getBoundingClientRect(),
      cx = br.left + br.width / 2,
      cy = br.top + br.height / 2;
    function mv(ev) {
      if (!moved) {
        if (Math.hypot(ev.clientX - px, ev.clientY - py) < 3) return;
        moved = true;
        snapshot();
      }
      var dx = ((ev.clientX - px) / rect.width) * 100,
        dy = ((ev.clientY - py) / rect.height) * 100;
      if (mode === 'move') {
        b.x = clamp(Math.round(s0.x + dx), 0, 100 - b.w);
        b.y = clamp(Math.round(s0.y + dy), 0, 100 - b.h);
      } else if (mode === 'se') {
        b.w = clamp(Math.round(s0.w + dx), 5, 100 - b.x);
        b.h = clamp(Math.round(s0.h + dy), 4, 100 - b.y);
      } else {
        var a =
          (Math.atan2(ev.clientY - cy, ev.clientX - cx) * 180) / Math.PI + 90;
        if (ev.shiftKey) a = Math.round(a / 15) * 15;
        b.rot = ((Math.round(a) % 360) + 360) % 360;
      }
      b.pos = true;
      syncLive(b);
    }
    function up() {
      window.removeEventListener('pointermove', mv);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
    }
    window.addEventListener('pointermove', mv);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  }

  host.addEventListener('pointerdown', function (e) {
    if (e.button !== 0) return;
    var d = e.target.closest('.blk');
    if (editing) {
      if (
        d &&
        d.getAttribute('data-id') === editing.id &&
        e.target.closest('.t')
      )
        return;
      stopEdit();
    }
    if (!d) {
      setSel(null);
      return;
    }
    var mode = e.target.closest('.h-rot')
      ? 'rot'
      : e.target.closest('.h-se')
        ? 'se'
        : 'move';
    var id = d.getAttribute('data-id');
    setSel(id, true);
    e.preventDefault();
    startGesture(mode, e, getBlock(id), d);
  });

  /* ---- text editing ---- */
  function startEdit(id, selectAll) {
    var b = getBlock(id),
      d = blockEl(id);
    if (!b || !d || b.t === 'img') return;
    var n = d.querySelector('.t');
    snapshot();
    n.setAttribute('contenteditable', 'true');
    n.setAttribute('spellcheck', 'false');
    d.classList.add('editing');
    editing = { id: id, node: n };
    n.focus();
    var r = document.createRange();
    r.selectNodeContents(n);
    if (!selectAll) r.collapse(false);
    var sl = window.getSelection();
    sl.removeAllRanges();
    sl.addRange(r);
  }
  function stopEdit() {
    if (!editing) return;
    var id = editing.id;
    editing.node.removeAttribute('contenteditable');
    editing = null;
    renderCanvas();
    renderThumbs();
    renderProps();
    renderSrc(false);
    var d = blockEl(id);
    if (d && sel === id) {
      d.classList.add('sel');
      addHandles(d);
      d.focus({ preventScroll: true });
    }
  }
  host.addEventListener('dblclick', function (e) {
    var d = e.target.closest('.blk');
    if (!d || e.target.closest('.h-se, .h-rot') || editing) return;
    setSel(d.getAttribute('data-id'), false);
    startEdit(d.getAttribute('data-id'), false);
  });
  host.addEventListener('input', function () {
    if (!editing) return;
    var b = getBlock(editing.id);
    if (!b) return;
    if (b.t === 'ul')
      b.items = Array.prototype.map.call(editing.node.children, function (li) {
        return li.textContent;
      });
    else b.text = editing.node.textContent;
    renderThumb(cur);
    renderSrc(true);
  });
  host.addEventListener('paste', function (e) {
    if (!editing) return;
    e.preventDefault();
    var t = (e.clipboardData || window.clipboardData)
      .getData('text/plain')
      .replace(/\s*\n+\s*/g, ' ');
    document.execCommand('insertText', false, t);
  });
  host.addEventListener('keydown', function (e) {
    if (editing) {
      if (e.key === 'Escape') {
        e.preventDefault();
        stopEdit();
      } else if (e.key === 'Enter' && editing.node.tagName !== 'UL') {
        e.preventDefault();
        stopEdit();
      }
      return;
    }
    var d = e.target.closest && e.target.closest('.blk');
    if (!d) return;
    var b = getBlock(d.getAttribute('data-id'));
    if (!b) return;
    var step = e.shiftKey ? 5 : 1,
      k = e.key;
    if (
      k === 'ArrowLeft' ||
      k === 'ArrowRight' ||
      k === 'ArrowUp' ||
      k === 'ArrowDown'
    ) {
      e.preventDefault();
      snapshot();
      if (k === 'ArrowLeft') b.x = clamp(b.x - step, 0, 100 - b.w);
      if (k === 'ArrowRight') b.x = clamp(b.x + step, 0, 100 - b.w);
      if (k === 'ArrowUp') b.y = clamp(b.y - step, 0, 100 - b.h);
      if (k === 'ArrowDown') b.y = clamp(b.y + step, 0, 100 - b.h);
      b.pos = true;
      setSel(b.id, false);
      syncLive(b);
    } else if (k === 'Enter') {
      e.preventDefault();
      setSel(b.id, false);
      startEdit(b.id, false);
    } else if (k === 'Delete' || k === 'Backspace') {
      e.preventDefault();
      removeSel(b.id);
    } else if (k === 'Escape') {
      setSel(null);
    }
  });

  /* ---- actions ---- */
  function removeSel(id) {
    snapshot();
    slides[cur].blocks = slides[cur].blocks.filter(function (b) {
      return b.id !== id;
    });
    sel = null;
    refreshAll();
  }
  ed.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('[data-act]');
    if (!a || a.disabled) return;
    var act = a.getAttribute('data-act');
    if (editing) stopEdit();
    if (act === 'undo') undo();
    else if (act === 'redo') redo();
    else if (act === 'add') {
      snapshot();
      var b = mk('p', 10, 74, 60, 10, { text: 'New text' });
      slides[cur].blocks.push(b);
      sel = b.id;
      refreshAll();
      startEdit(b.id, true);
    } else if (act === 'reset') {
      var s = getSel();
      if (!s) return;
      snapshot();
      s.x = s.d[0];
      s.y = s.d[1];
      s.w = s.d[2];
      s.h = s.d[3];
      s.rot = 0;
      s.pos = false;
      refreshAll();
    } else if (act === 'delete') {
      if (sel) removeSel(sel);
    } else if (act === 'restore') {
      snapshot();
      slides = initial();
      cur = 0;
      sel = null;
      refreshAll();
    }
  });
  variantSel.addEventListener('change', function () {
    snapshot();
    slides[cur].variant = variantSel.value;
    renderCanvas();
    renderThumbs();
    renderSrc(true);
    if (sel) {
      var d = blockEl(sel);
      if (d) {
        d.classList.add('sel');
      }
    }
  });
  Object.keys(fields).forEach(function (f) {
    fields[f].addEventListener('input', function () {
      var b = getSel();
      if (!b) return;
      var v = parseFloat(fields[f].value);
      if (isNaN(v)) return;
      if (!dirty) {
        snapshot();
        dirty = true;
      }
      b[f] = clamp(Math.round(v), LIM[f][0], LIM[f][1]);
      b.pos = true;
      syncLive(b);
    });
    fields[f].addEventListener('blur', function () {
      dirty = false;
      renderProps();
    });
  });
  ed.addEventListener('keydown', function (e) {
    if (editing || (e.target.closest && e.target.closest('input, select')))
      return;
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      if (e.shiftKey) redo();
      else undo();
    }
  });

  buildThumbs();
  refreshAll();
})();

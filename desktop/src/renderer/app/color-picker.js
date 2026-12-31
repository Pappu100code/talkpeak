'use strict';

// a saturation and brightness square with a hue strip under it; colours go in and come out as #rrggbb
(function () {
  const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));

  function hsvToHex(h, s, v) {
    const channel = (n) => {
      const k = (n + h / 60) % 6;
      const c = v - v * s * Math.max(0, Math.min(k, 4 - k, 1));
      return Math.round(c * 255).toString(16).padStart(2, '0');
    };
    return `#${channel(5)}${channel(3)}${channel(1)}`;
  }

  function hexToHsv(hex) {
    const n = parseInt(hex.slice(1), 16);
    const r = (n >> 16) / 255;
    const g = ((n >> 8) & 255) / 255;
    const b = (n & 255) / 255;
    const max = Math.max(r, g, b);
    const d = max - Math.min(r, g, b);
    let h = 0;
    if (d) {
      if (max === r) h = (g - b) / d;
      else if (max === g) h = (b - r) / d + 2;
      else h = (r - g) / d + 4;
      h = (h * 60 + 360) % 360;
    }
    return { h, s: max ? d / max : 0, v: max };
  }

  function node(tag, className, attrs = {}) {
    const n = document.createElement(tag);
    n.className = className;
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
    return n;
  }

  // follows the pointer until it's let go, reporting where it is as 0-1 across and down the element
  function track(target, onMove) {
    target.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      target.focus();
      target.setPointerCapture(e.pointerId);
      const move = (ev) => {
        const r = target.getBoundingClientRect();
        onMove(clamp((ev.clientX - r.left) / r.width), clamp((ev.clientY - r.top) / r.height));
      };
      const end = () => {
        target.removeEventListener('pointermove', move);
        target.removeEventListener('pointerup', end);
        target.removeEventListener('pointercancel', end);
      };
      target.addEventListener('pointermove', move);
      target.addEventListener('pointerup', end);
      target.addEventListener('pointercancel', end);
      move(e);
    });
  }

  function mount(root, { onInput } = {}) {
    const hsv = { h: 0, s: 1, v: 1 };
    const area = node('div', 'cp-area', { role: 'slider', tabindex: '0', 'aria-label': 'Saturation and brightness' });
    const areaThumb = node('span', 'cp-thumb');
    const hue = node('div', 'cp-hue', { role: 'slider', tabindex: '0', 'aria-label': 'Hue', 'aria-valuemin': '0', 'aria-valuemax': '360' });
    const hueThumb = node('span', 'cp-thumb');
    area.append(areaThumb);
    hue.append(hueThumb);
    root.textContent = '';
    root.append(area, hue);

    const hex = () => hsvToHex(hsv.h, hsv.s, hsv.v);

    function render() {
      root.style.setProperty('--hue', String(Math.round(hsv.h)));
      root.style.setProperty('--color', hex());
      areaThumb.style.left = `${hsv.s * 100}%`;
      areaThumb.style.top = `${(1 - hsv.v) * 100}%`;
      hueThumb.style.left = `${(hsv.h / 360) * 100}%`;
      area.setAttribute('aria-valuetext', `Saturation ${Math.round(hsv.s * 100)}%, brightness ${Math.round(hsv.v * 100)}%`);
      hue.setAttribute('aria-valuenow', String(Math.round(hsv.h)));
    }

    // a drag fires many more events than the screen can show, so draw and report once per frame
    let frame = 0;
    function changed() {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        render();
        onInput?.(hex());
      });
    }

    track(area, (x, y) => {
      hsv.s = x;
      hsv.v = 1 - y;
      changed();
    });
    track(hue, (x) => {
      hsv.h = x * 360;
      changed();
    });

    // arrows nudge by 1%, or 10% with Shift
    area.addEventListener('keydown', (e) => {
      const step = e.shiftKey ? 0.1 : 0.01;
      const move = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] }[e.key];
      if (!move) return;
      e.preventDefault();
      hsv.s = clamp(hsv.s + move[0]);
      hsv.v = clamp(hsv.v + move[1]);
      changed();
    });
    hue.addEventListener('keydown', (e) => {
      const step = e.shiftKey ? 10 : 1;
      const next = { ArrowLeft: hsv.h - step, ArrowDown: hsv.h - step, ArrowRight: hsv.h + step, ArrowUp: hsv.h + step, Home: 0, End: 360 }[e.key];
      if (next === undefined) return;
      e.preventDefault();
      hsv.h = clamp(next, 0, 360);
      changed();
    });

    render();
    return {
      // doesn't call onInput; greys keep the hue they had so the strip doesn't jump back to red
      set(value) {
        const next = hexToHsv(value);
        hsv.s = next.s;
        hsv.v = next.v;
        if (next.s > 0 && next.v > 0) hsv.h = next.h;
        render();
      },
    };
  }

  window.ColorPicker = { mount };
})();

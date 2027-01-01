/* Material You dynamic color engine for SPlayer Next
 * Generates a Material Design 3 tonal scheme (light/dark) from the active
 * SPlayer seed color (or a user-picked wallpaper seed) and overrides the
 * app's runtime theme variables. Also mounts a small Material You FAB /
 * bottom sheet for picking a wallpaper seed color.
 */
(function () {
  'use strict';
  if (window.__materialYouLoaded) return;
  window.__materialYouLoaded = true;

  var SEED_KEY = 'material-you:seed';
  var root = document.documentElement;
  var varsEl = document.getElementById('material-you-vars');
  if (!varsEl) {
    varsEl = document.createElement('style');
    varsEl.id = 'material-you-vars';
    (document.head || root).appendChild(varsEl);
  }

  /* ---------- color math: sRGB <-> CIELAB (D65) ---------- */
  function clamp(x, a, b) {
    return Math.min(b, Math.max(a, x));
  }
  function srgbToLinear(v) {
    v /= 255;
    return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  }
  function linearToSrgb(v) {
    return v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055;
  }
  function rgbToLab(r, g, b) {
    var R = srgbToLinear(r), G = srgbToLinear(g), B = srgbToLinear(b);
    var x = (0.4124564 * R + 0.3575761 * G + 0.1804375 * B) / 0.95047;
    var y = 0.2126729 * R + 0.7151522 * G + 0.072175 * B;
    var z = (0.0193339 * R + 0.119192 * G + 0.9503041 * B) / 1.08883;
    function f(t) {
      return t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116;
    }
    var fx = f(x), fy = f(y), fz = f(z);
    return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
  }
  function labToLinear(L, a, b) {
    var fy = (L + 16) / 116, fx = fy + a / 500, fz = fy - b / 200;
    function inv(t) {
      return t > 0.206893 ? t * t * t : (t - 16 / 116) / 7.787;
    }
    var x = inv(fx) * 0.95047, y = inv(fy), z = inv(fz) * 1.08883;
    return [
      3.2404542 * x - 1.5371385 * y - 0.4985314 * z,
      -0.969266 * x + 1.8760108 * y + 0.041556 * z,
      0.0556434 * x - 0.2040259 * y + 1.0572252 * z,
    ];
  }
  /* L*: 0..100, C: chroma, H: hue degrees -> "r g b" (gamut-mapped) */
  function lchToRgb(L, C, H) {
    var rad = (H * Math.PI) / 180;
    var lo = 0, hi = C;
    var lin = labToLinear(L, 0, 0);
    for (var i = 0; i < 16; i++) {
      var c = (lo + hi) / 2;
      var t = labToLinear(L, c * Math.cos(rad), c * Math.sin(rad));
      if (t.every(function (v) { return v >= -0.0005 && v <= 1.0005; })) {
        lin = t;
        lo = c;
      } else {
        hi = c;
      }
    }
    return lin
      .map(function (v) {
        return Math.round(clamp(linearToSrgb(clamp(v, 0, 1)) * 255, 0, 255));
      })
      .join(' ');
  }
  function hexToRgb(hex) {
    var h = String(hex || '').replace('#', '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  }
  function parseTriplet(str) {
    var m = String(str || '').trim().match(/^([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/);
    return m ? [parseFloat(m[1]), parseFloat(m[2]), parseFloat(m[3])] : null;
  }
  function hueOfRgb(rgb) {
    var lab = rgbToLab(rgb[0], rgb[1], rgb[2]);
    return (Math.atan2(lab[2], lab[1]) * 180 / Math.PI + 360) % 360;
  }

  /* ---------- Material 3 tonal scheme ---------- */
  function buildScheme(seedHue, dark) {
    var P = { h: seedHue, c: 46 };
    var S = { h: seedHue, c: 14 };
    var T = { h: (seedHue + 60) % 360, c: 26 };
    var N = { h: seedHue, c: 3.2 };
    var NV = { h: seedHue, c: 7 };
    var E = { h: 27, c: 50 };
    function t(p, tone) {
      return lchToRgb(tone, p.c, p.h);
    }
    if (dark) {
      return {
        primary: t(P, 80), onPrimary: t(P, 20), primaryContainer: t(P, 30), onPrimaryContainer: t(P, 90),
        secondary: t(S, 80), onSecondary: t(S, 20), secondaryContainer: t(S, 30), onSecondaryContainer: t(S, 90),
        tertiary: t(T, 80), onTertiary: t(T, 20), tertiaryContainer: t(T, 30), onTertiaryContainer: t(T, 90),
        error: t(E, 80), onError: t(E, 20), errorContainer: t(E, 30), onErrorContainer: t(E, 90),
        surface: t(N, 8), onSurface: t(N, 91), surfaceVariant: t(NV, 30), onSurfaceVariant: t(NV, 80),
        outline: t(NV, 60), outlineVariant: t(NV, 30),
        surfaceDim: t(N, 6), surfaceBright: t(N, 36),
        surfaceContainerLowest: t(N, 5), surfaceContainerLow: t(N, 11), surfaceContainer: t(N, 14),
        surfaceContainerHigh: t(N, 19), surfaceContainerHighest: t(N, 24),
        inverseSurface: t(N, 90), inverseOnSurface: t(N, 20), inversePrimary: t(P, 40), scrim: '0 0 0',
      };
    }
    return {
      primary: t(P, 40), onPrimary: t(P, 100), primaryContainer: t(P, 90), onPrimaryContainer: t(P, 10),
      secondary: t(S, 40), onSecondary: t(S, 100), secondaryContainer: t(S, 90), onSecondaryContainer: t(S, 10),
      tertiary: t(T, 40), onTertiary: t(T, 100), tertiaryContainer: t(T, 90), onTertiaryContainer: t(T, 10),
      error: t(E, 40), onError: t(E, 100), errorContainer: t(E, 90), onErrorContainer: t(E, 10),
      surface: t(N, 98), onSurface: t(N, 10), surfaceVariant: t(NV, 90), onSurfaceVariant: t(NV, 30),
      outline: t(NV, 50), outlineVariant: t(NV, 80),
      surfaceDim: t(N, 87), surfaceBright: t(N, 98),
      surfaceContainerLowest: t(N, 100), surfaceContainerLow: t(N, 96), surfaceContainer: t(N, 94),
      surfaceContainerHigh: t(N, 92), surfaceContainerHighest: t(N, 90),
      inverseSurface: t(N, 20), inverseOnSurface: t(N, 95), inversePrimary: t(P, 80), scrim: '0 0 0',
    };
  }

  /* ---------- read SPlayer's live inline palette ---------- */
  function inlineVar(name) {
    return root.style.getPropertyValue(name).trim();
  }
  function isDark() {
    return root.classList.contains('dark');
  }
  function resolveSeedHue() {
    var custom = null;
    try { custom = localStorage.getItem(SEED_KEY); } catch (e) {}
    if (custom && /^#[0-9a-fA-F]{3,8}$/.test(custom)) {
      var hex = custom.slice(0, 7);
      var rgb = hexToRgb(hex);
      if (rgb.every(function (v) { return !isNaN(v); })) return hueOfRgb(rgb);
    }
    var best = null;
    var names = ['--s-primary', '--s-primary-container'];
    for (var i = 0; i < names.length; i++) {
      var rgb = parseTriplet(inlineVar(names[i]));
      if (!rgb) continue;
      var lab = rgbToLab(rgb[0], rgb[1], rgb[2]);
      var chroma = Math.hypot(lab[1], lab[2]);
      if (!best || chroma > best.chroma) {
        best = { chroma: chroma, hue: (Math.atan2(lab[2], lab[1]) * 180 / Math.PI + 360) % 360 };
      }
    }
    return best ? best.hue : 25;
  }

  var currentScheme = null;
  function apply() {
    var dark = isDark();
    var hue = resolveSeedHue();
    var s = buildScheme(hue, dark);
    currentScheme = s;
    var map = {
      '--s-primary': s.primary,
      '--s-on-primary': s.onPrimary,
      '--s-primary-container': s.primaryContainer,
      '--s-on-primary-container': s.onPrimaryContainer,
      '--s-secondary': s.secondary,
      '--s-on-secondary': s.onSecondary,
      '--s-secondary-container': s.secondaryContainer,
      '--s-on-secondary-container': s.onSecondaryContainer,
      '--s-surface': s.surface,
      '--s-surface-alt': s.surfaceContainerHigh,
      '--s-surface-panel': s.surfaceContainer,
      '--s-surface-bright': s.surfaceContainerHighest,
      '--s-on-surface': s.onSurface,
      '--s-on-surface-variant': s.onSurfaceVariant,
      '--s-outline': s.outline,
      '--s-outline-variant': s.outlineVariant,
      '--s-app-bg': 'rgb(' + s.surface + ')',
      '--my-primary': s.primary,
      '--my-on-primary': s.onPrimary,
      '--my-primary-container': s.primaryContainer,
      '--my-on-primary-container': s.onPrimaryContainer,
      '--my-secondary': s.secondary,
      '--my-on-secondary': s.onSecondary,
      '--my-secondary-container': s.secondaryContainer,
      '--my-on-secondary-container': s.onSecondaryContainer,
      '--my-tertiary': s.tertiary,
      '--my-on-tertiary': s.onTertiary,
      '--my-tertiary-container': s.tertiaryContainer,
      '--my-on-tertiary-container': s.onTertiaryContainer,
      '--my-error': s.error,
      '--my-on-error': s.onError,
      '--my-error-container': s.errorContainer,
      '--my-on-error-container': s.onErrorContainer,
      '--my-surface': s.surface,
      '--my-surface-dim': s.surfaceDim,
      '--my-surface-bright': s.surfaceBright,
      '--my-surface-container-lowest': s.surfaceContainerLowest,
      '--my-surface-container-low': s.surfaceContainerLow,
      '--my-surface-container': s.surfaceContainer,
      '--my-surface-container-high': s.surfaceContainerHigh,
      '--my-surface-container-highest': s.surfaceContainerHighest,
      '--my-on-surface': s.onSurface,
      '--my-on-surface-variant': s.onSurfaceVariant,
      '--my-outline': s.outline,
      '--my-outline-variant': s.outlineVariant,
      '--my-inverse-surface': s.inverseSurface,
      '--my-inverse-on-surface': s.inverseOnSurface,
      '--my-inverse-primary': s.inversePrimary,
    };
    var css = ':root{';
    for (var k in map) css += k + ':' + map[k] + ' !important;';
    css += '}';
    if (varsEl.textContent !== css) varsEl.textContent = css;
    root.setAttribute('data-material-you', '1');
    root.setAttribute('data-my-dark', dark ? '1' : '0');
    if (sheet && sheet.updateActive) sheet.updateActive();
  }

  var rafId = 0;
  function scheduleApply() {
    if (rafId) return;
    rafId = requestAnimationFrame(function () {
      rafId = 0;
      apply();
    });
  }

  /* ---------- Material You seed picker (FAB + bottom sheet) ---------- */
  var SEEDS = [
    { name: '珊瑚', hex: '#FE7971' },
    { name: '紫罗兰', hex: '#8B7CF6' },
    { name: '森林', hex: '#4CAF7A' },
    { name: '海洋', hex: '#4C8DF6' },
    { name: '落日', hex: '#F2A03D' },
    { name: '玫瑰', hex: '#E85D9E' },
    { name: '青柠', hex: '#8BC34A' },
    { name: '靛蓝', hex: '#5C6BC0' },
  ];
  var sheet = null;
  function getStoredSeed() {
    try { return localStorage.getItem(SEED_KEY); } catch (e) { return null; }
  }
  function setSeed(hex) {
    try {
      if (hex) localStorage.setItem(SEED_KEY, hex);
      else localStorage.removeItem(SEED_KEY);
    } catch (e) {}
    apply();
  }

  function mountPicker() {
    if (sheet || document.getElementById('material-you-root')) return;
    var host = document.createElement('div');
    host.id = 'material-you-root';
    document.body.appendChild(host);
    var shadow = host.attachShadow({ mode: 'open' });
    shadow.innerHTML =
      '<style>' +
      ':host{all:initial}' +
      '.wrap{position:fixed;right:22px;bottom:104px;z-index:9990;font-family:"Segoe UI Variable Display","Segoe UI","Microsoft YaHei UI","Microsoft YaHei",sans-serif}' +
      '.fab{width:56px;height:56px;border:none;border-radius:18px;display:flex;align-items:center;justify-content:center;cursor:pointer;background:rgb(var(--my-primary-container));color:rgb(var(--my-on-primary-container));box-shadow:0 4px 8px 3px rgb(0 0 0 / .16),0 1px 3px rgb(0 0 0 / .22);transition:transform .22s cubic-bezier(.2,.8,.2,1),box-shadow .22s,border-radius .22s;outline:none}' +
      '.fab:hover{transform:scale(1.06);box-shadow:0 6px 12px 4px rgb(0 0 0 / .18),0 2px 4px rgb(0 0 0 / .22)}' +
      '.fab:active{transform:scale(.94)}' +
      '.fab:focus-visible{outline:2px solid rgb(var(--my-primary));outline-offset:3px}' +
      '.fab svg{width:26px;height:26px;fill:currentColor}' +
      '.scrim{position:fixed;inset:0;background:rgb(0 0 0 / .42);opacity:0;pointer-events:none;transition:opacity .24s cubic-bezier(.2,0,0,1);z-index:-1}' +
      '.sheet{position:fixed;left:50%;bottom:0;width:min(480px,calc(100vw - 32px));transform:translate(-50%,110%);background:rgb(var(--my-surface-container-high));color:rgb(var(--my-on-surface));border-radius:28px 28px 0 0;box-shadow:0 -8px 32px rgb(0 0 0 / .32);padding:10px 24px 26px;box-sizing:border-box;transition:transform .36s cubic-bezier(.2,.8,.2,1),opacity .24s;z-index:1;opacity:0}' +
      '.open .scrim{opacity:1;pointer-events:auto}' +
      '.open .sheet{transform:translate(-50%,0);opacity:1}' +
      '.handle{width:32px;height:4px;border-radius:999px;background:rgb(var(--my-on-surface-variant) / .4);margin:0 auto 16px}' +
      '.head{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:4px}' +
      '.title{font-size:22px;font-weight:600;letter-spacing:-.2px}' +
      '.close{width:36px;height:36px;border:none;border-radius:999px;background:transparent;color:rgb(var(--my-on-surface-variant));cursor:pointer;display:flex;align-items:center;justify-content:center;transition:background .2s}' +
      '.close:hover{background:rgb(var(--my-on-surface) / .08)}' +
      '.close svg{width:20px;height:20px;fill:currentColor}' +
      '.sub{font-size:13px;line-height:1.55;color:rgb(var(--my-on-surface-variant));margin:0 0 18px}' +
      '.label{font-size:12px;font-weight:600;letter-spacing:.4px;color:rgb(var(--my-on-surface-variant));margin:0 0 10px}' +
      '.grid{display:grid;grid-template-columns:repeat(4,1fr);gap:12px;margin-bottom:18px}' +
      '.sw{position:relative;display:flex;flex-direction:column;align-items:center;gap:6px;background:none;border:none;padding:0;cursor:pointer;font-family:inherit}' +
      '.dot{width:52px;height:52px;border-radius:18px;display:flex;align-items:center;justify-content:center;color:#fff;box-shadow:inset 0 0 0 1px rgb(255 255 255 / .18);transition:transform .2s cubic-bezier(.2,.8,.2,1),border-radius .2s}' +
      '.sw:hover .dot{transform:scale(1.07);border-radius:50%}' +
      '.sw.active .dot{outline:3px solid rgb(var(--my-primary));outline-offset:2px;border-radius:50%}' +
      '.dot svg{width:20px;height:20px;fill:currentColor;opacity:0;transition:opacity .2s}' +
      '.sw.active .dot svg{opacity:1}' +
      '.sw span{font-size:12px;color:rgb(var(--my-on-surface-variant))}' +
      '.sw.active span{color:rgb(var(--my-primary));font-weight:600}' +
      '.actions{display:flex;flex-wrap:wrap;gap:10px}' +
      '.act{flex:1;min-width:150px;height:44px;border-radius:999px;border:none;display:flex;align-items:center;justify-content:center;gap:8px;font-family:inherit;font-size:14px;font-weight:600;cursor:pointer;transition:background .2s,transform .15s}' +
      '.act:active{transform:scale(.97)}' +
      '.act svg{width:18px;height:18px;fill:currentColor}' +
      '.act.tonal{background:rgb(var(--my-secondary-container));color:rgb(var(--my-on-secondary-container))}' +
      '.act.tonal:hover{background:rgb(var(--my-secondary-container) / .85)}' +
      '.act.text{background:transparent;color:rgb(var(--my-primary))}' +
      '.act.text:hover{background:rgb(var(--my-primary) / .08)}' +
      '.hint{font-size:11px;color:rgb(var(--my-on-surface-variant) / .75);margin-top:12px;text-align:center}' +
      '@media(max-width:560px){.wrap{right:14px;bottom:96px}}' +
      '</style>' +
      '<div class="wrap">' +
      '<div class="scrim"></div>' +
      '<section class="sheet" role="dialog" aria-label="Material You 壁纸取色">' +
      '<div class="handle"></div>' +
      '<div class="head"><div class="title">Material You</div><button class="close" aria-label="关闭"><svg viewBox="0 0 24 24"><path d="M19 6.41 17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"/></svg></button></div>' +
      '<p class="sub">从壁纸或封面提取种子色，自动生成整套 Material You 色调（主色、容器、表面与描边）。</p>' +
      '<p class="label">壁纸取色</p>' +
      '<div class="grid"></div>' +
      '<div class="actions">' +
      '<button class="act tonal" data-act="follow"><svg viewBox="0 0 24 24"><path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm0 18V4a8 8 0 0 1 0 16z"/></svg>跟随 SPlayer 主题色</button>' +
      '<button class="act text" data-act="eyedropper"><svg viewBox="0 0 24 24"><path d="M20.71 5.63 18.37 3.29a1 1 0 0 0-1.41 0l-3.12 3.12-1.41-1.42-1.42 1.42 1.42 1.41-8.6 8.6A2 2 0 0 0 3 18.24V21h2.76a2 2 0 0 0 1.41-.59l8.6-8.6 1.42 1.42 1.41-1.42-1.41-1.41 3.11-3.12a1 1 0 0 0 .01-1.42zM5.76 19H5v-.76l8.6-8.6 1.17 1.17L5.76 19z"/></svg>屏幕取色</button>' +
      '</div>' +
      '<div class="hint">选择会立即生效并记住；浅色 / 深色随 SPlayer 外观模式自动切换</div>' +
      '</section>' +
      '<button class="fab" aria-label="Material You 壁纸取色" title="Material You 壁纸取色"><svg viewBox="0 0 24 24"><path d="M12 3a9 9 0 0 0 0 18c1.1 0 2-.9 2-2 0-.51-.2-.97-.53-1.31-.33-.34-.53-.8-.53-1.31 0-1.1.9-2 2-2h2.36A4.23 4.23 0 0 0 21 10.15 7.18 7.18 0 0 0 12 3zm-5.5 9a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3zm3-4a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3zm5 0a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3zm3 4a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3z"/></svg></button>' +
      '</div>';

    var wrap = shadow.querySelector('.wrap');
    var grid = shadow.querySelector('.grid');
    var fab = shadow.querySelector('.fab');
    var sheetEl = shadow.querySelector('.sheet');
    var closeBtn = shadow.querySelector('.close');

    function open() {
      wrap.classList.add('open');
      fab.style.visibility = 'hidden';
    }
    function close() {
      wrap.classList.remove('open');
      fab.style.visibility = '';
    }
    function renderSeeds() {
      var current = getStoredSeed();
      grid.innerHTML = '';
      SEEDS.forEach(function (s) {
        var b = document.createElement('button');
        b.className = 'sw' + (current && current.toLowerCase() === s.hex.toLowerCase() ? ' active' : '');
        b.type = 'button';
        b.dataset.hex = s.hex;
        b.innerHTML = '<span class="dot" style="background:' + s.hex + '"><svg viewBox="0 0 24 24"><path d="M9 16.17 4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z"/></svg></span><span>' + s.name + '</span>';
        b.addEventListener('click', function () {
          setSeed(s.hex);
          renderSeeds();
        });
        grid.appendChild(b);
      });
    }
    sheet = {
      updateActive: function () {
        if (!grid) return;
        var current = getStoredSeed();
        Array.prototype.forEach.call(grid.querySelectorAll('.sw'), function (b) {
          b.classList.toggle('active', !!current && current.toLowerCase() === (b.dataset.hex || '').toLowerCase());
        });
      },
    };
    fab.addEventListener('click', function () {
      renderSeeds();
      open();
    });
    closeBtn.addEventListener('click', close);
    shadow.querySelector('.scrim').addEventListener('click', close);
    shadow.querySelector('[data-act="follow"]').addEventListener('click', function () {
      setSeed(null);
      renderSeeds();
      close();
    });
    shadow.querySelector('[data-act="eyedropper"]').addEventListener('click', function () {
      if (typeof window.EyeDropper !== 'function') {
        var hint = shadow.querySelector('.hint');
        if (hint) hint.textContent = '当前环境不支持屏幕取色，请选择上方色块或跟随 SPlayer 主题色';
        return;
      }
      try {
        var picker = new window.EyeDropper();
        picker.open().then(function (res) {
          if (res && res.sRGBHex) {
            setSeed(res.sRGBHex);
            renderSeeds();
            close();
          }
        }).catch(function () {});
      } catch (e) {}
    });
    document.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape' && wrap.classList.contains('open')) {
        ev.stopPropagation();
        close();
      }
    }, true);
    renderSeeds();
  }

  /* ---------- boot ---------- */
  function boot() {
    apply();
    try {
      new MutationObserver(scheduleApply).observe(root, { attributes: true, attributeFilter: ['style', 'class', 'data-appearance-style'] });
    } catch (e) {}
    if (window.matchMedia) {
      try {
        window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', scheduleApply);
      } catch (e) {}
    }
    // Wait for the Vue app shell before mounting the picker.
    var tries = 0;
    (function waitForApp() {
      if (document.querySelector('#app .player-shell') || ++tries > 120) {
        mountPicker();
        scheduleApply();
        return;
      }
      setTimeout(waitForApp, 250);
    })();
  }

  window.__materialYou = {
    apply: apply,
    setSeed: setSeed,
    clearSeed: function () { setSeed(null); },
    getScheme: function () { return currentScheme; },
    hueOf: function (hex) { return hueOfRgb(hexToRgb(hex)); },
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true });
  else boot();
})();

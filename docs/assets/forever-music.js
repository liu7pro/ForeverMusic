(() => {
  const root = document.documentElement;
  const THEME_KEY = 'domeos-home-theme';

  /* ==========================================================================
     主站同款交互：主题切换 / 导航吸顶描边 / 移动端抽屉
     ========================================================================== */
  const themeBtn = document.getElementById('themeBtn');
  if (themeBtn) {
    themeBtn.addEventListener('click', () => {
      const next = root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      root.setAttribute('data-theme', next);
      try {
        localStorage.setItem(THEME_KEY, next);
      } catch {
        // 忽略：无痕模式等环境禁用 localStorage
      }
    });
  }

  const nav = document.getElementById('nav');
  function onScroll() {
    if (nav) nav.classList.toggle('stuck', window.scrollY > 4);
  }
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  const menuBtn = document.getElementById('menuBtn');
  const drawer = document.getElementById('drawer');
  if (menuBtn && drawer) {
    menuBtn.addEventListener('click', () => {
      const open = drawer.classList.toggle('open');
      menuBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
    drawer.addEventListener('click', (e) => {
      if (e.target.tagName === 'A') {
        drawer.classList.remove('open');
        menuBtn.setAttribute('aria-expanded', 'false');
      }
    });
  }

  /* ==========================================================================
     Toast
     ========================================================================== */
  const toastLayer = document.getElementById('fmToastLayer');
  function showToast(message) {
    if (!toastLayer) return;
    const toast = document.createElement('div');
    toast.className = 'fm-toast';
    toast.textContent = message;
    toastLayer.appendChild(toast);
    window.setTimeout(() => {
      toast.classList.add('is-leaving');
      window.setTimeout(() => toast.remove(), 240);
    }, 2200);
  }

  /* ==========================================================================
     Material You 取色引擎
     与客户端 forever-music-material-you/theme/material-you.js 同一套算法：
     种子色 → CIELAB 色相 → LCH 色调阶梯 → Material 3 明暗配色
     （此处只作用于右侧「实时预览」窗口，页面本身保持主站 Fluent 风格）
     ========================================================================== */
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
    const R = srgbToLinear(r);
    const G = srgbToLinear(g);
    const B = srgbToLinear(b);
    const x = (0.4124564 * R + 0.3575761 * G + 0.1804375 * B) / 0.95047;
    const y = 0.2126729 * R + 0.7151522 * G + 0.072175 * B;
    const z = (0.0193339 * R + 0.119192 * G + 0.9503041 * B) / 1.08883;
    const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
    const fx = f(x);
    const fy = f(y);
    const fz = f(z);
    return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
  }
  function labToLinear(L, a, b) {
    const fy = (L + 16) / 116;
    const fx = fy + a / 500;
    const fz = fy - b / 200;
    const inv = (t) => (t > 0.206893 ? t * t * t : (t - 16 / 116) / 7.787);
    const x = inv(fx) * 0.95047;
    const y = inv(fy);
    const z = inv(fz) * 1.08883;
    return [
      3.2404542 * x - 1.5371385 * y - 0.4985314 * z,
      -0.969266 * x + 1.8760108 * y + 0.041556 * z,
      0.0556434 * x - 0.2040259 * y + 1.0572252 * z,
    ];
  }
  function lchToRgb(L, C, H) {
    const rad = (H * Math.PI) / 180;
    let lo = 0;
    let hi = C;
    let lin = labToLinear(L, 0, 0);
    for (let i = 0; i < 16; i++) {
      const c = (lo + hi) / 2;
      const t = labToLinear(L, c * Math.cos(rad), c * Math.sin(rad));
      if (t.every((v) => v >= -0.0005 && v <= 1.0005)) {
        lin = t;
        lo = c;
      } else {
        hi = c;
      }
    }
    return lin
      .map((v) => Math.round(clamp(linearToSrgb(clamp(v, 0, 1)) * 255, 0, 255)))
      .join(' ');
  }
  function hexToRgb(hex) {
    let h = String(hex || '').replace('#', '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  }
  function hueOfRgb(rgb) {
    const lab = rgbToLab(rgb[0], rgb[1], rgb[2]);
    return ((Math.atan2(lab[2], lab[1]) * 180) / Math.PI + 360) % 360;
  }
  function tripletToHex(tri) {
    return (
      '#' +
      tri
        .split(' ')
        .map((n) => Number(n).toString(16).padStart(2, '0'))
        .join('')
        .toUpperCase()
    );
  }
  function normalizeHex(hex) {
    const rgb = hexToRgb(hex);
    if (rgb.some((v) => Number.isNaN(v))) return null;
    return tripletToHex(rgb.join(' '));
  }
  function buildScheme(seedHue, dark) {
    const P = { h: seedHue, c: 46 };
    const S = { h: seedHue, c: 14 };
    const T = { h: (seedHue + 60) % 360, c: 26 };
    const N = { h: seedHue, c: 3.2 };
    const NV = { h: seedHue, c: 7 };
    const t = (p, tone) => lchToRgb(tone, p.c, p.h);
    if (dark) {
      return {
        primary: t(P, 80),
        onPrimary: t(P, 20),
        primaryContainer: t(P, 30),
        onPrimaryContainer: t(P, 90),
        secondary: t(S, 80),
        onSecondary: t(S, 20),
        secondaryContainer: t(S, 30),
        onSecondaryContainer: t(S, 90),
        tertiary: t(T, 80),
        onTertiary: t(T, 20),
        tertiaryContainer: t(T, 30),
        onTertiaryContainer: t(T, 90),
        surface: t(N, 8),
        onSurface: t(N, 91),
        surfaceVariant: t(NV, 30),
        onSurfaceVariant: t(NV, 80),
        outline: t(NV, 60),
        outlineVariant: t(NV, 30),
        surfaceContainerLowest: t(N, 5),
        surfaceContainerLow: t(N, 11),
        surfaceContainer: t(N, 14),
        surfaceContainerHigh: t(N, 19),
        surfaceContainerHighest: t(N, 24),
      };
    }
    return {
      primary: t(P, 40),
      onPrimary: t(P, 100),
      primaryContainer: t(P, 90),
      onPrimaryContainer: t(P, 10),
      secondary: t(S, 40),
      onSecondary: t(S, 100),
      secondaryContainer: t(S, 90),
      onSecondaryContainer: t(S, 10),
      tertiary: t(T, 40),
      onTertiary: t(T, 100),
      tertiaryContainer: t(T, 90),
      onTertiaryContainer: t(T, 10),
      surface: t(N, 98),
      onSurface: t(N, 10),
      surfaceVariant: t(NV, 90),
      onSurfaceVariant: t(NV, 30),
      outline: t(NV, 50),
      outlineVariant: t(NV, 80),
      surfaceContainerLowest: t(N, 100),
      surfaceContainerLow: t(N, 96),
      surfaceContainer: t(N, 94),
      surfaceContainerHigh: t(N, 92),
      surfaceContainerHighest: t(N, 90),
    };
  }

  /* ---------- 预览状态 ---------- */
  const SEED_KEY = 'forever-music:seed';
  const MODE_KEY = 'forever-music:mode';
  const DEFAULT_SEED = '#FE7971';

  const previewEl = document.getElementById('fmPreview');
  if (!previewEl) return;

  const seedButtons = Array.from(document.querySelectorAll('.fm-seed'));
  const modeButtons = Array.from(document.querySelectorAll('.fm-mode button'));
  const customInput = document.getElementById('fmCustomSeed');
  const customBtn = document.getElementById('fmCustomBtn');
  const coverBtn = document.getElementById('fmCoverBtn');
  const stateEl = document.getElementById('fmPreviewState');

  const toneEls = {
    primary: { swatch: document.getElementById('fmTonePrimary'), hex: document.getElementById('fmTonePrimaryHex') },
    primaryContainer: {
      swatch: document.getElementById('fmTonePrimaryContainer'),
      hex: document.getElementById('fmTonePrimaryContainerHex'),
    },
    secondaryContainer: {
      swatch: document.getElementById('fmToneSecondaryContainer'),
      hex: document.getElementById('fmToneSecondaryContainerHex'),
    },
    tertiary: { swatch: document.getElementById('fmToneTertiary'), hex: document.getElementById('fmToneTertiaryHex') },
  };

  let seedHex = normalizeHex(readStored(SEED_KEY)) || DEFAULT_SEED;
  let mode = readStored(MODE_KEY) === 'light' ? 'light' : 'dark';

  function readStored(key) {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  }
  function writeStored(key, value) {
    try {
      localStorage.setItem(key, value);
    } catch {
      // 忽略
    }
  }

  function applyTheme() {
    const scheme = buildScheme(hueOfRgb(hexToRgb(seedHex)), mode === 'dark');
    for (const [key, value] of Object.entries(scheme)) {
      previewEl.style.setProperty('--my-' + key.replace(/[A-Z]/g, (m) => '-' + m.toLowerCase()), value);
    }
    previewEl.dataset.mode = mode;

    Object.entries(toneEls).forEach(([key, el]) => {
      const hex = tripletToHex(scheme[key]);
      if (el.swatch) el.swatch.style.background = hex;
      if (el.hex) el.hex.textContent = hex;
    });

    const upper = seedHex.toUpperCase();
    seedButtons.forEach((btn) => {
      const active = (btn.dataset.hex || '').toUpperCase() === upper;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
    modeButtons.forEach((btn) => {
      const active = btn.dataset.mode === mode;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
    if (stateEl) {
      stateEl.textContent = `${mode === 'dark' ? '深色' : '浅色'} · 种子色 ${upper}`;
    }
    if (customInput) customInput.value = seedHex.toLowerCase();
  }

  function setSeed(hex, toastText) {
    const normalized = normalizeHex(hex);
    if (!normalized) return;
    seedHex = normalized;
    writeStored(SEED_KEY, seedHex);
    applyTheme();
    if (toastText) showToast(toastText);
  }

  function setMode(nextMode, toastText) {
    mode = nextMode === 'light' ? 'light' : 'dark';
    writeStored(MODE_KEY, mode);
    applyTheme();
    if (toastText) showToast(toastText);
  }

  seedButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      const name = btn.dataset.name || '自定义';
      setSeed(btn.dataset.hex, `已切换种子色：${name} ${(btn.dataset.hex || '').toUpperCase()}`);
    });
  });

  const COVER_SEEDS = [
    { name: '晚风', hex: '#F4A6B8' },
    { name: '夏夜', hex: '#5C6BC0' },
    { name: '清晨', hex: '#F2A03D' },
    { name: '森林', hex: '#4CAF7A' },
    { name: '日落', hex: '#FE7971' },
  ];
  let coverIndex = 0;
  if (coverBtn) {
    coverBtn.addEventListener('click', () => {
      let pick = COVER_SEEDS[coverIndex % COVER_SEEDS.length];
      coverIndex += 1;
      if (pick.hex.toUpperCase() === seedHex.toUpperCase()) {
        pick = COVER_SEEDS[coverIndex % COVER_SEEDS.length];
        coverIndex += 1;
      }
      setSeed(pick.hex, `已跟随歌曲封面主题色：${pick.name} ${pick.hex}`);
    });
  }

  if (customBtn && customInput) {
    customBtn.addEventListener('click', () => customInput.click());
    customInput.addEventListener('input', () => setSeed(customInput.value));
    customInput.addEventListener('change', () => {
      const hex = normalizeHex(customInput.value);
      if (hex) setSeed(hex, `已应用自定义颜色 ${hex}`);
    });
  }

  modeButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      const next = btn.dataset.mode === 'light' ? 'light' : 'dark';
      if (next === mode) return;
      setMode(next, next === 'dark' ? '已切换到深色模式' : '已切换到浅色模式');
    });
  });

  applyTheme();
})();

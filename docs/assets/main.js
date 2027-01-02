(() => {
  const SEED_KEY = 'material-you:seed';
  const MODE_KEY = 'material-you:mode';
  const DEFAULT_SEED = '#FE7971';
  const DEFAULT_MODE = 'dark';

  const root = document.documentElement;
  const scroller = document.querySelector('.page-scroll');
  const toastLayer = document.getElementById('toastLayer');
  const metaTheme = document.querySelector('meta[name="theme-color"]');

  /* ==========================================================================
     Material You 取色引擎
     与客户端 forever-music-material-you/theme/material-you.js 同一套算法：
     种子色 → CIELAB 色相 → LCH 色调阶梯 → Material 3 明暗配色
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

  function buildScheme(seedHue, dark) {
    const P = { h: seedHue, c: 46 };
    const S = { h: seedHue, c: 14 };
    const T = { h: (seedHue + 60) % 360, c: 26 };
    const N = { h: seedHue, c: 3.2 };
    const NV = { h: seedHue, c: 7 };
    const E = { h: 27, c: 50 };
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
        error: t(E, 80),
        onError: t(E, 20),
        errorContainer: t(E, 30),
        onErrorContainer: t(E, 90),
        surface: t(N, 8),
        onSurface: t(N, 91),
        surfaceVariant: t(NV, 30),
        onSurfaceVariant: t(NV, 80),
        outline: t(NV, 60),
        outlineVariant: t(NV, 30),
        surfaceDim: t(N, 6),
        surfaceBright: t(N, 36),
        surfaceContainerLowest: t(N, 5),
        surfaceContainerLow: t(N, 11),
        surfaceContainer: t(N, 14),
        surfaceContainerHigh: t(N, 19),
        surfaceContainerHighest: t(N, 24),
        inverseSurface: t(N, 90),
        inverseOnSurface: t(N, 20),
        inversePrimary: t(P, 40),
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
      error: t(E, 40),
      onError: t(E, 100),
      errorContainer: t(E, 90),
      onErrorContainer: t(E, 10),
      surface: t(N, 98),
      onSurface: t(N, 10),
      surfaceVariant: t(NV, 90),
      onSurfaceVariant: t(NV, 30),
      outline: t(NV, 50),
      outlineVariant: t(NV, 80),
      surfaceDim: t(N, 87),
      surfaceBright: t(N, 98),
      surfaceContainerLowest: t(N, 100),
      surfaceContainerLow: t(N, 96),
      surfaceContainer: t(N, 94),
      surfaceContainerHigh: t(N, 92),
      surfaceContainerHighest: t(N, 90),
      inverseSurface: t(N, 20),
      inverseOnSurface: t(N, 95),
      inversePrimary: t(P, 80),
    };
  }

  function normalizeHex(hex) {
    const rgb = hexToRgb(hex);
    if (rgb.some((v) => Number.isNaN(v))) return null;
    return tripletToHex(rgb.join(' '));
  }

  /* ---------- 状态读写 ---------- */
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
      // 忽略：无痕模式等环境禁用 localStorage
    }
  }

  let seedHex = normalizeHex(readStored(SEED_KEY)) || DEFAULT_SEED;
  let mode = readStored(MODE_KEY) === 'light' ? 'light' : DEFAULT_MODE;

  /* ---------- DOM 引用 ---------- */
  const seedButtons = Array.from(document.querySelectorAll('.seed'));
  const modeButtons = Array.from(document.querySelectorAll('.mode-btn'));
  const customInput = document.getElementById('customSeedInput');
  const coverBtn = document.getElementById('coverSeedBtn');
  const customBtn = document.getElementById('customSeedBtn');
  const themeToggle = document.getElementById('themeToggle');
  const themeToggleMobile = document.getElementById('themeToggleMobile');
  const themeLabel = document.getElementById('themeToggleLabel');
  const themeLabelMobile = document.getElementById('themeToggleMobileLabel');
  const previewCurrent = document.getElementById('previewCurrent');

  const toneEls = {
    primary: { swatch: document.getElementById('tonePrimary'), hex: document.getElementById('tonePrimaryHex') },
    primaryContainer: {
      swatch: document.getElementById('tonePrimaryContainer'),
      hex: document.getElementById('tonePrimaryContainerHex'),
    },
    secondaryContainer: {
      swatch: document.getElementById('toneSecondaryContainer'),
      hex: document.getElementById('toneSecondaryContainerHex'),
    },
    tertiary: { swatch: document.getElementById('toneTertiary'), hex: document.getElementById('toneTertiaryHex') },
  };

  /* ---------- 应用主题 ---------- */
  let currentScheme = null;

  function applyTheme() {
    const scheme = buildScheme(hueOfRgb(hexToRgb(seedHex)), mode === 'dark');
    currentScheme = scheme;
    for (const [key, value] of Object.entries(scheme)) {
      const cssVar = '--my-' + key.replace(/[A-Z]/g, (m) => '-' + m.toLowerCase());
      root.style.setProperty(cssVar, value);
    }
    root.dataset.mode = mode;
    if (metaTheme) metaTheme.setAttribute('content', tripletToHex(scheme.surface));
    updatePaletteUI(scheme);
  }

  function updatePaletteUI(scheme) {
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
    Object.entries(toneEls).forEach(([key, el]) => {
      const hex = tripletToHex(scheme[key]);
      if (el.swatch) el.swatch.style.background = hex;
      if (el.hex) el.hex.textContent = hex;
    });
    if (previewCurrent) {
      previewCurrent.textContent = `种子色 ${upper} · ${mode === 'dark' ? '深色' : '浅色'}`;
    }
    const nextLabel = mode === 'dark' ? '浅色模式' : '深色模式';
    if (themeLabel) themeLabel.textContent = nextLabel;
    if (themeLabelMobile) themeLabelMobile.textContent = nextLabel;
    const toggleAria = mode === 'dark' ? '切换到浅色模式' : '切换到深色模式';
    if (themeToggle) themeToggle.setAttribute('aria-label', toggleAria);
    if (themeToggleMobile) themeToggleMobile.setAttribute('aria-label', toggleAria);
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

  /* ---------- 配色交互 ---------- */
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
    customInput.addEventListener('input', () => {
      setSeed(customInput.value);
    });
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

  function toggleMode() {
    const next = mode === 'dark' ? 'light' : 'dark';
    setMode(next, next === 'dark' ? '已切换到深色模式' : '已切换到浅色模式');
  }

  if (themeToggle) themeToggle.addEventListener('click', toggleMode);
  if (themeToggleMobile) themeToggleMobile.addEventListener('click', toggleMode);

  applyTheme();

  /* ==========================================================================
     Toast
     ========================================================================== */
  function showToast(message) {
    if (!toastLayer) return;
    const toast = document.createElement('div');
    toast.className = 'toast';
    toast.textContent = message;
    toastLayer.appendChild(toast);
    window.setTimeout(() => {
      toast.classList.add('is-leaving');
      window.setTimeout(() => toast.remove(), 260);
    }, 2200);
  }

  document.querySelectorAll('[data-toast]').forEach((el) => {
    el.addEventListener('click', () => showToast(el.dataset.toast));
  });

  /* ==========================================================================
     导航高亮 / 滚动进度 / 上下节
     ========================================================================== */
  const navItems = Array.from(document.querySelectorAll('.side-item[data-nav]'));
  const navOrder = ['top', 'highlights', 'preview', 'palette', 'features', 'about'];
  const sectionEls = navOrder
    .map((id) => document.getElementById(id))
    .filter((el) => el && el.id !== 'top');
  const dockFill = document.getElementById('dockProgressFill');
  let activeSection = 'top';

  function setActive(id) {
    activeSection = id;
    navItems.forEach((item) => {
      const active = item.dataset.nav === id;
      item.classList.toggle('is-active', active);
      if (active) item.setAttribute('aria-current', 'page');
      else item.removeAttribute('aria-current');
    });
  }

  function updateOnScroll() {
    if (!scroller) return;
    const max = scroller.scrollHeight - scroller.clientHeight;
    const progress = max > 0 ? Math.min(1, Math.max(0, scroller.scrollTop / max)) : 0;
    if (dockFill) dockFill.style.width = (progress * 100).toFixed(1) + '%';

    if (scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 8) {
      setActive(sectionEls.length ? sectionEls[sectionEls.length - 1].id : 'top');
      return;
    }
    const containerTop = scroller.getBoundingClientRect().top;
    let active = 'top';
    for (const section of sectionEls) {
      const offset = section.getBoundingClientRect().top - containerTop;
      if (offset <= 180) active = section.id;
    }
    if (scroller.scrollTop < 60) active = 'top';
    setActive(active);
  }

  if (scroller) {
    let ticking = false;
    scroller.addEventListener(
      'scroll',
      () => {
        if (ticking) return;
        ticking = true;
        window.requestAnimationFrame(() => {
          ticking = false;
          updateOnScroll();
        });
      },
      { passive: true },
    );
    updateOnScroll();
  }

  function scrollToSection(id) {
    if (!scroller) return;
    if (id === 'top') {
      scroller.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    const el = document.getElementById(id);
    if (!el) return;
    const top =
      el.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop - 12;
    scroller.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
  }

  const prevBtn = document.getElementById('prevSection');
  const nextBtn = document.getElementById('nextSection');
  const backToTop = document.getElementById('backToTop');

  if (prevBtn) {
    prevBtn.addEventListener('click', () => {
      const idx = navOrder.indexOf(activeSection);
      scrollToSection(navOrder[Math.max(0, idx - 1)]);
    });
  }
  if (nextBtn) {
    nextBtn.addEventListener('click', () => {
      const idx = navOrder.indexOf(activeSection);
      scrollToSection(navOrder[Math.min(navOrder.length - 1, idx + 1)]);
    });
  }
  if (backToTop) {
    backToTop.addEventListener('click', () => scrollToSection('top'));
  }
})();

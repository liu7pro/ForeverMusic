/* Material You dynamic color engine + settings integration for Forever Music
 * - Generates a Material Design 3 tonal scheme (light/dark) from the active
 *   theme seed color (or a user-picked wallpaper seed) and overrides the app's
 *   runtime theme variables.
 * - Moves the wallpaper color picker into the full-screen Settings dialog
 *   ("配色方案" section).
 * - Cleans up the About page, keeps the layout fixed to the default mode and
 *   adds small brand / UX touches.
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
  function buildScheme(seedHue, dark, neutral) {
    var P = { h: seedHue, c: neutral ? 0 : 46 };
    var S = { h: seedHue, c: neutral ? 0 : 14 };
    var T = { h: (seedHue + 60) % 360, c: neutral ? 0 : 26 };
    var N = { h: seedHue, c: neutral ? 0 : 3.2 };
    var NV = { h: seedHue, c: neutral ? 0 : 7 };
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

  /* ---------- read the app's live inline palette ---------- */
  function inlineVar(name) {
    return root.style.getPropertyValue(name).trim();
  }
  function isDark() {
    return root.classList.contains('dark');
  }
  function getThemeStore() {
    try {
      var appEl = document.querySelector('#app');
      var vueApp = appEl && appEl.__vue_app__;
      var pinia = vueApp && vueApp.config && vueApp.config.globalProperties && vueApp.config.globalProperties.$pinia;
      return pinia && pinia._s && pinia._s.get ? pinia._s.get('theme') : null;
    } catch (e) {
      return null;
    }
  }
  function parseHexHue(hex) {
    if (!hex || !/^#[0-9a-fA-F]{3,8}$/.test(hex)) return null;
    var h = hex.slice(0, 7);
    if (h.length === 4) h = '#' + h[1] + h[1] + h[2] + h[2] + h[3] + h[3];
    var rgb = hexToRgb(h);
    if (!rgb.every(function (v) { return !isNaN(v); })) return null;
    return hueOfRgb(rgb);
  }
  function resolveThemeSeed() {
    var store = getThemeStore();
    var source = store ? store.source : null;
    var hex = null;
    if (source === 'solid') return { hue: 0, neutral: true };
    if (source === 'custom') {
      hex = store.customColor;
    } else if (source === 'cover') {
      hex = store.coverColor || (store.appearanceStyle === 'image' ? store.imageBackgroundColor : null);
      if (!hex) {
        var coverNames = ['--s-cover-base', '--s-cover'];
        for (var c = 0; c < coverNames.length; c++) {
          var coverTri = parseTriplet(inlineVar(coverNames[c]));
          if (!coverTri) continue;
          var coverLab = rgbToLab(coverTri[0], coverTri[1], coverTri[2]);
          if (Math.hypot(coverLab[1], coverLab[2]) > 8) {
            return { hue: (Math.atan2(coverLab[2], coverLab[1]) * 180 / Math.PI + 360) % 360, neutral: false };
          }
        }
        return { hue: 0, neutral: true };
      }
    } else if (source === 'default') {
      hex = (store && store.activeColor) || '#fe7971';
    } else {
      var coverTri = parseTriplet(inlineVar('--s-cover-base')) || parseTriplet(inlineVar('--s-cover'));
      if (coverTri) {
        var lab = rgbToLab(coverTri[0], coverTri[1], coverTri[2]);
        if (Math.hypot(lab[1], lab[2]) > 8) {
          return { hue: (Math.atan2(lab[2], lab[1]) * 180 / Math.PI + 360) % 360, neutral: false };
        }
      }
      var prim = parseTriplet(inlineVar('--s-primary'));
      if (prim) return { hue: hueOfRgb(prim), neutral: false };
      hex = '#fe7971';
    }
    var hue = parseHexHue(hex);
    if (hue === null) return { hue: 25, neutral: false };
    return { hue: hue, neutral: false };
  }

  var currentScheme = null;
  function apply() {
    var dark = isDark();
    var seed = resolveThemeSeed();
    var s = buildScheme(seed.hue, dark, seed.neutral);
    currentScheme = s;
    var map = {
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
    updatePaletteUI();
  }

  var rafId = 0;
  function scheduleApply() {
    if (rafId) return;
    rafId = requestAnimationFrame(function () {
      rafId = 0;
      apply();
    });
  }

  /* ---------- localized palette / about strings ---------- */
  var PALETTE_I18N = {
    'zh-CN': {
      nav: '配色方案', title: '配色方案',
      desc: '从歌曲封面提取种子色，自动生成整套 Material You 色调（主色、容器、表面与描边）。选择会立即生效并记住。',
      seedHeading: '壁纸取色', previewHeading: '实时预览', play: '播放',
      primary: '主色', primaryContainer: '主色容器', secondaryContainer: '次色容器', tertiary: '第三色',
      follow: '跟随歌曲封面主题色', custom: '自定义颜色',
      hintCustom: '当前使用自定义颜色 {color} · 选择会立即生效并记住；浅色 / 深色随应用外观模式自动切换',
      hintFollow: '当前跟随歌曲封面主题色 · 选择壁纸种子色或自定义颜色会立即生效并记住；浅色 / 深色随应用外观模式自动切换',
      seeds: ['珊瑚', '紫罗兰', '森林', '海洋', '落日', '玫瑰', '青柠', '靛蓝'],
      back: '返回', github: 'GitHub 仓库',
    },
    'en-US': {
      nav: 'Color Scheme', title: 'Color Scheme',
      desc: 'Extract a seed color from the song cover and generate a full Material You tonal palette (primary, containers, surfaces, outlines). Changes apply instantly and are remembered.',
      seedHeading: 'Cover Colors', previewHeading: 'Live Preview', play: 'Play',
      primary: 'Primary', primaryContainer: 'Primary Container', secondaryContainer: 'Secondary Container', tertiary: 'Tertiary',
      follow: 'Follow Song Cover', custom: 'Custom Color',
      hintCustom: 'Using custom color {color} · Changes apply instantly and are remembered; light/dark follows the app appearance mode',
      hintFollow: 'Following the song cover color · Picking a cover seed or custom color applies instantly and is remembered; light/dark follows the app appearance mode',
      seeds: ['Coral', 'Violet', 'Forest', 'Ocean', 'Sunset', 'Rose', 'Lime', 'Indigo'],
      back: 'Back', github: 'GitHub Repository',
    },
    'zh-TW': {
      nav: '配色方案', title: '配色方案',
      desc: '從歌曲封面擷取種子色，自動產生整套 Material You 色調（主色、容器、表面與描邊）。選擇會立即生效並記住。',
      seedHeading: '封面取色', previewHeading: '即時預覽', play: '播放',
      primary: '主色', primaryContainer: '主色容器', secondaryContainer: '次色容器', tertiary: '第三色',
      follow: '跟隨歌曲封面主題色', custom: '自訂顏色',
      hintCustom: '目前使用自訂顏色 {color} · 選擇會立即生效並記住；淺色 / 深色隨應用外觀模式自動切換',
      hintFollow: '目前跟隨歌曲封面主題色 · 選擇封面種子色或自訂顏色會立即生效並記住；淺色 / 深色隨應用外觀模式自動切換',
      seeds: ['珊瑚', '紫羅蘭', '森林', '海洋', '落日', '玫瑰', '青檸', '靛藍'],
      back: '返回', github: 'GitHub 儲存庫',
    },
    'ja-JP': {
      nav: 'カラースキーム', title: 'カラースキーム',
      desc: '楽曲のカバーからシードカラーを抽出し、Material You のトーン一式（プライマリ、コンテナ、サーフェス、アウトライン）を自動生成します。選択は即時に反映され保存されます。',
      seedHeading: 'カバーから抽出', previewHeading: 'ライブプレビュー', play: '再生',
      primary: 'プライマリ', primaryContainer: 'プライマリコンテナ', secondaryContainer: 'セカンダリコンテナ', tertiary: 'ターシャリ',
      follow: '楽曲カバーに合わせる', custom: 'カスタムカラー',
      hintCustom: 'カスタムカラー {color} を使用中 · 選択は即時に反映され保存されます。ライト / ダークはアプリの外観モードに従います',
      hintFollow: '楽曲カバーのテーマカラーに連動中 · カバーのシード色またはカスタムカラーを選ぶと即時に反映され保存されます。ライト / ダークはアプリの外観モードに従います',
      seeds: ['コーラル', 'バイオレット', 'フォレスト', 'オーシャン', 'サンセット', 'ローズ', 'ライム', 'インディゴ'],
      back: '戻る', github: 'GitHub リポジトリ',
    },
    'ko-KR': {
      nav: '색상 구성', title: '색상 구성',
      desc: '노래 커버에서 시드 색상을 추출해 Material You 색조 세트(기본색, 컨테이너, 표면, 테두리)를 자동 생성합니다. 선택 즉시 적용되며 기억됩니다.',
      seedHeading: '커버 색상', previewHeading: '실시간 미리보기', play: '재생',
      primary: '기본색', primaryContainer: '기본색 컨테이너', secondaryContainer: '보조색 컨테이너', tertiary: '3차 색상',
      follow: '노래 커버 따르기', custom: '사용자 지정 색상',
      hintCustom: '사용자 지정 색상 {color} 사용 중 · 선택 즉시 적용되며 기억됩니다. 밝게 / 어둡게는 앱 모양 모드에 따릅니다',
      hintFollow: '노래 커버 테마 색상 따르는 중 · 커버 시드 색상 또는 사용자 지정 색상을 선택하면 즉시 적용되고 기억됩니다. 밝게 / 어둡게는 앱 모양 모드에 따릅니다',
      seeds: ['코랄', '바이올렛', '포레스트', '오션', '선셋', '로즈', '라임', '인디고'],
      back: '뒤로', github: 'GitHub 저장소',
    },
    'ru-RU': {
      nav: 'Цветовая схема', title: 'Цветовая схема',
      desc: 'Извлеките исходный цвет из обложки песни и автоматически создайте палитру Material You (основной цвет, контейнеры, поверхности, контуры). Изменения применяются сразу и сохраняются.',
      seedHeading: 'Цвета обложки', previewHeading: 'Предпросмотр', play: 'Воспроизвести',
      primary: 'Основной', primaryContainer: 'Контейнер основного', secondaryContainer: 'Контейнер вторичного', tertiary: 'Третичный',
      follow: 'Следовать обложке песни', custom: 'Свой цвет',
      hintCustom: 'Используется свой цвет {color} · Изменения применяются сразу и сохраняются; светлая / тёмная тема следует режиму оформления приложения',
      hintFollow: 'Цвет следует за обложкой песни · Выбор цвета обложки или своего цвета применяется сразу и сохраняется; светлая / тёмная тема следует режиму оформления приложения',
      seeds: ['Коралл', 'Фиолетовый', 'Лес', 'Океан', 'Закат', 'Роза', 'Лайм', 'Индиго'],
      back: 'Назад', github: 'Репозиторий GitHub',
    },
    'uk-UA': {
      nav: 'Колірна схема', title: 'Колірна схема',
      desc: 'Витягніть початковий колір з обкладинки пісні та автоматично створіть палітру Material You (основний колір, контейнери, поверхні, контури). Зміни застосовуються одразу та зберігаються.',
      seedHeading: 'Кольори обкладинки', previewHeading: 'Попередній перегляд', play: 'Відтворити',
      primary: 'Основний', primaryContainer: 'Контейнер основного', secondaryContainer: 'Контейнер вторинного', tertiary: 'Третинний',
      follow: 'Слідувати обкладинці пісні', custom: 'Власний колір',
      hintCustom: 'Використовується власний колір {color} · Зміни застосовуються одразу та зберігаються; світла / темна тема слідує режиму оформлення програми',
      hintFollow: 'Колір слідує за обкладинкою пісні · Вибір кольору обкладинки або власного кольору застосовується одразу та зберігається; світла / темна тема слідує режиму оформлення програми',
      seeds: ['Корал', 'Фіолетовий', 'Ліс', 'Океан', 'Захід сонця', 'Троянда', 'Лайм', 'Індиго'],
      back: 'Назад', github: 'Репозиторій GitHub',
    },
  };
  function paletteLang() {
    var l = String(document.documentElement.lang || '').toLowerCase();
    if (l.indexOf('zh-tw') === 0 || l.indexOf('zh-hk') === 0 || l.indexOf('zh-hant') === 0) return 'zh-TW';
    if (l.indexOf('zh') === 0) return 'zh-CN';
    if (l.indexOf('ja') === 0) return 'ja-JP';
    if (l.indexOf('ko') === 0) return 'ko-KR';
    if (l.indexOf('ru') === 0) return 'ru-RU';
    if (l.indexOf('uk') === 0) return 'uk-UA';
    return 'en-US';
  }
  function PS() { return PALETTE_I18N[paletteLang()] || PALETTE_I18N['zh-CN']; }

  /* ---------- wallpaper seed picker ---------- */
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
  var palettePanel = null;
  var paletteHint = null;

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

  function rgbOf(triplet) {
    return 'rgb(' + triplet + ')';
  }
  function updatePaletteUI() {
    if (!palettePanel) return;
    var S = PS();
    var navLabel = document.querySelector('[data-fm-nav="palette"] span');
    if (navLabel && navLabel.textContent !== S.nav) navLabel.textContent = S.nav;
    var headTitle = palettePanel.querySelector('.fm-palette-head h2');
    if (headTitle && headTitle.textContent !== S.title) headTitle.textContent = S.title;
    var headDesc = palettePanel.querySelector('.fm-palette-head p');
    if (headDesc && headDesc.textContent !== S.desc) headDesc.textContent = S.desc;
    var sectionHeads = palettePanel.querySelectorAll('.fm-palette-section h3');
    if (sectionHeads[0] && sectionHeads[0].textContent !== S.seedHeading) sectionHeads[0].textContent = S.seedHeading;
    if (sectionHeads[1] && sectionHeads[1].textContent !== S.previewHeading) sectionHeads[1].textContent = S.previewHeading;
    var labelMap = {
      play: S.play, primary: S.primary, primaryContainer: S.primaryContainer,
      secondaryContainer: S.secondaryContainer, tertiary: S.tertiary,
      follow: S.follow, custom: S.custom
    };
    var i18nEls = palettePanel.querySelectorAll('[data-fm-i18n]');
    for (var n = 0; n < i18nEls.length; n++) {
      var key = i18nEls[n].getAttribute('data-fm-i18n');
      var val = labelMap[key];
      if (val && i18nEls[n].textContent !== val) i18nEls[n].textContent = val;
    }
    var colorInput = palettePanel.querySelector('.fm-color-input');
    if (colorInput && colorInput.getAttribute('aria-label') !== S.custom) colorInput.setAttribute('aria-label', S.custom);
    var current = getStoredSeed();
    var swatches = palettePanel.querySelectorAll('.fm-seed');
    for (var i = 0; i < swatches.length; i++) {
      var b = swatches[i];
      var active = !!current && current.toLowerCase() === (b.dataset.hex || '').toLowerCase();
      b.classList.toggle('active', active);
      b.setAttribute('aria-pressed', active ? 'true' : 'false');
      var seedName = S.seeds[i] || '';
      var nameEl = b.querySelector('.fm-seed-name');
      if (nameEl && nameEl.textContent !== seedName) nameEl.textContent = seedName;
      var aria = seedName + ' ' + (b.dataset.hex || '');
      if (b.getAttribute('aria-label') !== aria) b.setAttribute('aria-label', aria);
    }
    if (!currentScheme) return;
    var s = currentScheme;
    var pairs = {
      primary: [s.primary, s.onPrimary],
      primaryContainer: [s.primaryContainer, s.onPrimaryContainer],
      secondaryContainer: [s.secondaryContainer, s.onSecondaryContainer],
      tertiary: [s.tertiary, s.onTertiary],
      surface: [s.surface, s.onSurface],
      surfaceContainerHigh: [s.surfaceContainerHigh, s.onSurface],
    };
    var dots = palettePanel.querySelectorAll('[data-fm-chip]');
    for (var j = 0; j < dots.length; j++) {
      var el = dots[j];
      var pair = pairs[el.getAttribute('data-fm-chip')];
      if (!pair) continue;
      el.style.backgroundColor = rgbOf(pair[0]);
      el.style.color = rgbOf(pair[1]);
      var swatch = el.closest ? el.closest('.fm-swatch') : null;
      var label = swatch ? swatch.querySelector('[data-fm-chip-value]') : null;
      if (label) {
        var nextLabel = '#' + pair[0].split(' ').map(function (v) {
          return ('0' + parseInt(v, 10).toString(16)).slice(-2);
        }).join('').toUpperCase();
        if (label.textContent !== nextLabel) label.textContent = nextLabel;
      }
    }
    var preview = palettePanel.querySelector('.fm-preview-mini');
    if (preview) {
      preview.style.backgroundColor = rgbOf(s.surface);
    }
    var top = palettePanel.querySelector('.fm-preview-mini-top');
    if (top) {
      top.style.backgroundColor = rgbOf(s.primaryContainer);
      top.style.color = rgbOf(s.onPrimaryContainer);
    }
    var card = palettePanel.querySelector('.fm-preview-mini-card');
    if (card) card.style.backgroundColor = rgbOf(s.surfaceContainerHigh);
    var pill = palettePanel.querySelector('.fm-preview-mini-pill');
    if (pill) {
      pill.style.backgroundColor = rgbOf(s.primary);
      pill.style.color = rgbOf(s.onPrimary);
    }
    if (paletteHint) {
      var stored = getStoredSeed();
      var hintTpl = stored ? S.hintCustom : S.hintFollow;
      var nextHint = hintTpl.replace('{color}', stored ? stored.toUpperCase() : '');
      if (paletteHint.textContent !== nextHint) paletteHint.textContent = nextHint;
    }
  }

  function createPalettePanel() {
    var panel = document.createElement('div');
    panel.className = 'fm-palette-panel';
    panel.setAttribute('data-fm-palette-panel', '1');
    panel.innerHTML =
      '<div class="fm-palette-head">' +
      '<h2>配色方案</h2>' +
      '<p>从歌曲封面提取种子色，自动生成整套 Material You 色调（主色、容器、表面与描边）。选择会立即生效并记住。</p>' +
      '</div>' +
      '<section class="fm-palette-section">' +
      '<h3>壁纸取色</h3>' +
      '<div class="fm-seed-grid"></div>' +
      '</section>' +
      '<section class="fm-palette-section">' +
      '<h3>实时预览</h3>' +
      '<div class="fm-palette-preview">' +
      '<div class="fm-preview-card">' +
      '<div class="fm-preview-mini">' +
      '<div class="fm-preview-mini-top">Forever Music</div>' +
      '<div class="fm-preview-mini-body"><div class="fm-preview-mini-card"></div><div class="fm-preview-mini-card" style="width:70%"></div><div class="fm-preview-mini-pill" data-fm-i18n="play">播放</div></div>' +
      '</div>' +
      '<div class="fm-swatch-grid">' +
      '<div class="fm-swatch"><span class="fm-swatch-dot" data-fm-chip="primary"></span><div class="fm-swatch-info"><b data-fm-i18n="primary">主色</b><small data-fm-chip-value></small></div></div>' +
      '<div class="fm-swatch"><span class="fm-swatch-dot" data-fm-chip="primaryContainer"></span><div class="fm-swatch-info"><b data-fm-i18n="primaryContainer">主色容器</b><small data-fm-chip-value></small></div></div>' +
      '<div class="fm-swatch"><span class="fm-swatch-dot" data-fm-chip="secondaryContainer"></span><div class="fm-swatch-info"><b data-fm-i18n="secondaryContainer">次色容器</b><small data-fm-chip-value></small></div></div>' +
      '<div class="fm-swatch"><span class="fm-swatch-dot" data-fm-chip="tertiary"></span><div class="fm-swatch-info"><b data-fm-i18n="tertiary">第三色</b><small data-fm-chip-value></small></div></div>' +
      '</div>' +
      '</div>' +
      '</section>' +
      '<div class="fm-palette-actions">' +
      '<button class="fm-act tonal" type="button" data-fm-act="follow"><svg viewBox="0 0 24 24"><path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm0 18V4a8 8 0 0 1 0 16z"/></svg><span data-fm-i18n="follow">跟随歌曲封面主题色</span></button>' +
      '<button class="fm-act text" type="button" data-fm-act="custom"><svg viewBox="0 0 24 24"><path d="M12 3c-4.97 0-9 4.03-9 9s4.03 9 9 9c.83 0 1.5-.67 1.5-1.5 0-.39-.15-.74-.39-1.01-.23-.26-.38-.61-.38-.99 0-.83.67-1.5 1.5-1.5H16c2.76 0 5-2.24 5-5 0-4.42-4.03-8-9-8zm-5.5 9c-.83 0-1.5-.67-1.5-1.5S5.67 9 6.5 9 8 9.67 8 10.5 7.33 12 6.5 12zm3-4C8.67 8 8 7.33 8 6.5S8.67 5 9.5 5s1.5.67 1.5 1.5S10.33 8 9.5 8zm5 0c-.83 0-1.5-.67-1.5-1.5S13.67 5 14.5 5s1.5.67 1.5 1.5S15.33 8 14.5 8zm3 4c-.83 0-1.5-.67-1.5-1.5S16.67 9 17.5 9s1.5.67 1.5 1.5-.67 1.5-1.5 1.5z"/></svg><span data-fm-i18n="custom">自定义颜色</span></button>' +
      '</div>' +
      '<p class="fm-palette-hint"></p>' +
      '<input type="color" class="fm-color-input" aria-label="自定义颜色" />';

    var grid = panel.querySelector('.fm-seed-grid');
    SEEDS.forEach(function (seed) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'fm-seed';
      b.dataset.hex = seed.hex;
      b.setAttribute('aria-label', seed.name + ' ' + seed.hex);
      b.innerHTML =
        '<span class="fm-seed-dot" style="background:' + seed.hex + '"><svg viewBox="0 0 24 24"><path d="M9 16.17 4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z"/></svg></span>' +
        '<span class="fm-seed-name">' + seed.name + '</span>';
      b.addEventListener('click', function () {
        setSeed(seed.hex);
      });
      grid.appendChild(b);
    });
    paletteHint = panel.querySelector('.fm-palette-hint');
    panel.querySelector('[data-fm-act="follow"]').addEventListener('click', function () {
      setSeed(null);
    });
    var colorInput = panel.querySelector('.fm-color-input');
    panel.querySelector('[data-fm-act="custom"]').addEventListener('click', function () {
      if (!colorInput) return;
      var current = getStoredSeed();
      if (current && /^#[0-9a-fA-F]{6}$/.test(current)) colorInput.value = current;
      else if (currentScheme && currentScheme.primary) {
        colorInput.value = '#' + currentScheme.primary.split(' ').map(function (v) {
          return ('0' + parseInt(v, 10).toString(16)).slice(-2);
        }).join('');
      }
      try { colorInput.click(); } catch (e) {}
    });
    if (colorInput) {
      colorInput.addEventListener('input', function () {
        if (/^#[0-9a-fA-F]{6}$/.test(colorInput.value)) setSeed(colorInput.value.toUpperCase());
      });
    }
    palettePanel = panel;
    return panel;
  }

  /* ---------- settings dialog integration ---------- */
  var backIcon =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 11H7.83l5.59-5.59L12 4l-8 8 8 8 1.41-1.41L7.83 13H20v-2z"/></svg>';
  var paletteIcon =
    '<svg class="size-5 shrink-0" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 3a9 9 0 0 0 0 18c1.1 0 2-.9 2-2 0-.51-.2-.97-.53-1.31-.33-.34-.53-.8-.53-1.31 0-1.1.9-2 2-2h2.36A4.23 4.23 0 0 0 21 10.15 7.18 7.18 0 0 0 12 3zm-5.5 9a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3zm3-4a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3zm5 0a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3zm3 4a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3z"/></svg>';

  function getSettingsDialog() {
    var dialogs = document.querySelectorAll('[role="dialog"]');
    for (var i = 0; i < dialogs.length; i++) {
      var d = dialogs[i];
      if (d.getAttribute('data-fm-settings') === '1') return d;
      var h2s = d.querySelectorAll('h2');
      var isSettings = false;
      for (var j = 0; j < h2s.length; j++) {
        var title = (h2s[j].textContent || '').trim();
        if (title === '设置' || title === 'Settings' || title === '設定' || title === 'Настройки' || title === 'Налаштування') {
          isSettings = true;
          break;
        }
      }
      if ((isSettings || d.querySelector('.w-70 nav')) && d.querySelector('nav')) return d;
    }
    return null;
  }

  function closeSettingsDialog(dialog) {
    var closeBtn = dialog.querySelector(':scope > button');
    if (closeBtn) {
      closeBtn.click();
      return;
    }
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  }

  function addBackButton(dialog, sidebar) {
    if (sidebar.querySelector('.fm-settings-back')) return;
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'fm-settings-back';
    btn.innerHTML = backIcon + '<span>' + PS().back + '</span>';
    btn.addEventListener('click', function () {
      closeSettingsDialog(dialog);
    });
    sidebar.insertBefore(btn, sidebar.firstChild);
  }

  function addBrandFooter(sidebar) {
    if (sidebar.querySelector('.fm-settings-brand')) return;
    var footer = sidebar.querySelector('.mt-auto');
    if (!footer) return;
    var span = document.createElement('span');
    span.className = 'fm-settings-brand';
    span.textContent = 'Forever Music';
    footer.insertBefore(span, footer.children[1] || null);
  }

  function enterPalette(dialog) {
    dialog.setAttribute('data-fm-panel', 'palette');
    var item = dialog.querySelector('[data-fm-nav="palette"]');
    if (item) {
      item.classList.add('fm-nav-active');
      if (item.scrollIntoView) item.scrollIntoView({ block: 'nearest' });
    }
    var sidebar = dialog.querySelector('.w-70');
    var right = sidebar ? sidebar.nextElementSibling : null;
    if (right) right.scrollTop = 0;
    updatePaletteUI();
  }

  function exitPalette(dialog) {
    if (!dialog.hasAttribute('data-fm-panel')) return;
    dialog.removeAttribute('data-fm-panel');
    var item = dialog.querySelector('[data-fm-nav="palette"]');
    if (item) item.classList.remove('fm-nav-active');
  }

  function hideAboutSection(content, titles) {
    if (!content) return;
    var nodes = content.querySelectorAll('h3, h4, h2, div');
    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      var txt = (el.textContent || '').trim();
      if (!txt || txt.length > 30) continue;
      for (var t = 0; t < titles.length; t++) {
        if (txt === titles[t]) {
          var sec = el.closest('section') || el.parentElement;
          if (sec && sec !== content && !sec.contains(content)) {
            sec.classList.add('fm-hidden');
          }
          break;
        }
      }
    }
  }

  var LOG_LABELS = ['打开日志', 'Open Logs', '打開日誌', 'ログを開く', '오픈 로그', 'Открыть журналы', 'Відкрити журнали'];
  var HIDE_TITLES = [
    '特别致谢', '特別致謝', '特別な感謝の気持ち', '특별한 감사', 'Особая благодарность', 'Особлива подяка', 'Special Thanks',
    '社区与资讯', '社區與資訊', 'コミュニティ', '지역 사회', 'Сообщество', 'Спільнота', 'Community',
    '更新', 'Update', 'アップデート', '업데이트', 'Обновление', 'Оновлення'
  ];
  function addGithubButton(content) {
    if (!content) return;
    var S = PS();
    var btn = content.querySelector('[data-fm-github]');
    if (!btn) {
      var buttons = content.querySelectorAll('button');
      var logBtn = null;
      for (var i = 0; i < buttons.length; i++) {
        var txt = (buttons[i].textContent || '').trim();
        if (LOG_LABELS.indexOf(txt) !== -1) { logBtn = buttons[i]; break; }
      }
      if (!logBtn || !logBtn.parentElement) return;
      btn = logBtn.cloneNode(true);
      btn.setAttribute('data-fm-github', '1');
      btn.addEventListener('click', function (ev) {
        ev.preventDefault();
        ev.stopPropagation();
        window.open('https://github.com/liu7pro/ForeverMusic', '_blank', 'noopener,noreferrer');
      });
      logBtn.parentElement.insertBefore(btn, logBtn.nextSibling);
    }
    if (btn.textContent !== S.github) btn.textContent = S.github;
  }

  var EASTER_EGG_URL = 'https://www.bilibili.com/video/BV1GJ411x7h7';
  function attachIconEasterEgg(content) {
    if (!content) return;
    var icon = content.querySelector('svg');
    if (!icon || icon.getAttribute('data-fm-egg') === '1') return;
    icon.setAttribute('data-fm-egg', '1');
    icon.style.cursor = 'pointer';
    var clicks = 0;
    var resetTimer = 0;
    icon.addEventListener('click', function (ev) {
      if (ev.button !== 0) return;
      clicks++;
      if (resetTimer) clearTimeout(resetTimer);
      if (clicks >= 5) {
        clicks = 0;
        window.open(EASTER_EGG_URL, '_blank', 'noopener,noreferrer');
        return;
      }
      resetTimer = setTimeout(function () { clicks = 0; }, 2500);
    });
  }

  function processAbout(dialog, content) {
    if (!content) return;
    var allText = content.textContent || '';
    // Only apply when the about page is rendered (creator logins are language-independent).
    if (allText.indexOf('liu7pro') === -1 && allText.indexOf('szyiye') === -1 && allText.indexOf('cangqiongya') === -1 && allText.indexOf('weilanlh') === -1) {
      return;
    }
    hideAboutSection(content, HIDE_TITLES);
    addGithubButton(content);
    attachIconEasterEgg(content);
  }

  function localizeSettingsBackButton(dialog) {
    var btn = dialog.querySelector(':scope > button.s-button');
    if (!btn) return;
    var label = PS().back || 'Back';
    if (btn.getAttribute('aria-label') !== label) btn.setAttribute('aria-label', label);
    if (btn.getAttribute('title') !== label) btn.setAttribute('title', label);
  }

  function enableDragScroll(el) {
    if (!el || el.__fmDragBound) return;
    el.__fmDragBound = true;
    var st = { down: false, moved: false, startX: 0, startLeft: 0, pointerId: null, lastX: 0, lastT: 0, vel: 0, raf: 0 };
    function stopMomentum() {
      if (st.raf) { cancelAnimationFrame(st.raf); st.raf = 0; }
    }
    el.addEventListener('pointerdown', function (e) {
      if (e.pointerType === 'touch') return;
      if (e.button !== 0) return;
      if (el.scrollWidth <= el.clientWidth + 1) return;
      stopMomentum();
      st.down = true; st.moved = false;
      st.startX = e.clientX; st.startLeft = el.scrollLeft; st.pointerId = e.pointerId;
      st.lastX = e.clientX; st.lastT = performance.now(); st.vel = 0;
    });
    el.addEventListener('pointermove', function (e) {
      if (!st.down || e.pointerId !== st.pointerId) return;
      var dx = e.clientX - st.startX;
      if (!st.moved && Math.abs(dx) > 5) {
        st.moved = true;
        el.classList.add('fm-tab-dragging');
        try { el.setPointerCapture(e.pointerId); } catch (err) {}
      }
      if (!st.moved) return;
      e.preventDefault();
      el.scrollLeft = st.startLeft - dx;
      var now = performance.now();
      var dt = now - st.lastT;
      if (dt > 0) {
        st.vel = (e.clientX - st.lastX) / dt;
        st.lastX = e.clientX; st.lastT = now;
      }
    });
    function endDrag(e) {
      if (!st.down) return;
      if (e && st.pointerId !== null && e.pointerId !== st.pointerId) return;
      st.down = false;
      el.classList.remove('fm-tab-dragging');
      if (st.pointerId !== null) {
        try { el.releasePointerCapture(st.pointerId); } catch (err) {}
      }
      if (st.moved) {
        el.__fmSuppressClickUntil = Date.now() + 260;
        var v = -st.vel;
        if (Math.abs(v) > 0.12) {
          var last = performance.now();
          var step = function (now) {
            var dt = Math.min(32, now - last);
            last = now;
            el.scrollLeft += v * dt;
            v *= Math.pow(0.94, dt / 16);
            if (Math.abs(v) > 0.02) st.raf = requestAnimationFrame(step);
            else st.raf = 0;
          };
          st.raf = requestAnimationFrame(step);
        }
      }
      st.moved = false;
      st.pointerId = null;
      st.vel = 0;
    }
    el.addEventListener('pointerup', endDrag);
    el.addEventListener('pointercancel', endDrag);
    el.addEventListener('click', function (e) {
      if (Date.now() < (el.__fmSuppressClickUntil || 0)) {
        e.preventDefault();
        e.stopPropagation();
      }
    }, true);
    el.addEventListener('dragstart', function (e) { e.preventDefault(); });
    el.addEventListener('wheel', function (e) {
      if (el.scrollWidth <= el.clientWidth + 1) return;
      if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
        el.scrollLeft += e.deltaY;
        e.preventDefault();
      }
    }, { passive: false });
  }

  function enhanceSettings(dialog) {
    var isNew = dialog.getAttribute('data-fm-settings') !== '1';
    if (isNew) dialog.setAttribute('data-fm-settings', '1');
    localizeSettingsBackButton(dialog);
    var sidebar = dialog.querySelector('.w-70');
    if (sidebar) {
      var tabScroll = sidebar.querySelector(':scope > div.flex-1.min-h-0.overflow-y-auto');
      if (tabScroll) enableDragScroll(tabScroll);
    }
    var right = null;
    if (sidebar) {
      var panes = dialog.querySelectorAll('.flex-1.overflow-y-auto');
      for (var p = 0; p < panes.length; p++) {
        if (panes[p] !== sidebar && !panes[p].contains(sidebar) && panes[p].parentElement === sidebar.parentElement) {
          right = panes[p];
          break;
        }
      }
      if (!right) right = sidebar.nextElementSibling;
    }
    if (!sidebar || !right) return;
    var content = right.querySelector('.animate-fade-in') || right.firstElementChild;
    if (content && content !== palettePanel && content.getAttribute('data-fm-settings-content') !== '1') {
      content.setAttribute('data-fm-settings-content', '1');
    }
    processAbout(dialog, content);
    updatePaletteUI();
  }

  /* ---------- keep the app on the classic layout ---------- */
  function forceLayoutDefault() {
    try {
      var appEl = document.querySelector('#app');
      var vueApp = appEl && appEl.__vue_app__;
      var pinia = vueApp && vueApp.config && vueApp.config.globalProperties && vueApp.config.globalProperties.$pinia;
      var state = pinia && pinia.state && pinia.state.value;
      var settings = state && state.settings;
      var store = pinia && pinia._s && pinia._s.get ? pinia._s.get('settings') : null;
      var themeStore = pinia && pinia._s && pinia._s.get ? pinia._s.get('theme') : null;
      if (themeStore && themeStore.globalTint === true) {
        themeStore.globalTint = false;
      }
      if (settings) {
        if (settings.appearance && settings.appearance.layoutMode !== 'default') {
          settings.appearance.layoutMode = 'default';
        }
        if (settings.appearance && settings.appearance.sidebarCollapsed !== true) {
          settings.appearance.sidebarCollapsed = true;
        }
        if (settings.system) {
          if (settings.system.download && settings.system.download.enabled !== true) {
            if (store && typeof store.setSystem === 'function') store.setSystem('download.enabled', true);
            else settings.system.download.enabled = true;
          }
          if (settings.system.system && settings.system.system.registerOrpheusProtocol) {
            if (store && typeof store.setSystem === 'function') store.setSystem('system.registerOrpheusProtocol', false);
            else settings.system.system.registerOrpheusProtocol = false;
          }
        }
      }
      if (state && state.status) {
        if (state.status.myPlaylistSource !== 'online') state.status.myPlaylistSource = 'online';
        if (state.status.likedPageTab !== 'online') state.status.likedPageTab = 'online';
      }
    } catch (e) {}
  }

  var scanTimer = 0;
  var lastForceScan = 0;
  function scheduleScan() {
    if (scanTimer) return;
    scanTimer = setTimeout(function () {
      scanTimer = 0;
      var now = Date.now();
      var hasDialog = !!document.querySelector('[role="dialog"]');
      if (hasDialog) {
        var dialog = getSettingsDialog();
        if (dialog) enhanceSettings(dialog);
      }
      if (hasDialog || now - lastForceScan > 500) {
        lastForceScan = now;
        forceLayoutDefault();
      }
      syncMobileShell();
      ensureFmUi();
    }, 60);
  }

  /* ---------- warm up the lazily loaded settings dialog ---------- */
  var settingsWarmed = false;
  function warmSettings() {
    if (settingsWarmed) return;
    settingsWarmed = true;
    try {
      var cssFiles = [
        './assets/SButton-g28x14Wt.css',
        './assets/SRadioGroup-p9VqzmQQ.css',
        './assets/chevron-left-DiXE_qpe.css',
      ];
      for (var i = 0; i < cssFiles.length; i++) {
        var href = new URL(cssFiles[i], location.href).href;
        var links = document.getElementsByTagName('link');
        var exists = false;
        for (var j = 0; j < links.length; j++) {
          if (links[j].rel === 'stylesheet' && links[j].href === href) {
            exists = true;
            break;
          }
        }
        if (exists) continue;
        var link = document.createElement('link');
        link.rel = 'stylesheet';
        link.href = href;
        (document.head || root).appendChild(link);
      }
    } catch (e) {}
    try {
      import('./assets/SettingsContent-BI0riY25.js').catch(function () {});
    } catch (e) {}
  }

  /* ---------- recover a settings dialog stuck on the loading fallback ---------- */
  var settingsLoadingSince = 0;
  var settingsLoadingRetried = false;
  function watchSettingsLoading() {
    var dialogs = document.querySelectorAll('[role="dialog"]');
    var loading = null;
    for (var i = 0; i < dialogs.length; i++) {
      var d = dialogs[i];
      if (d.getAttribute('data-fm-settings') === '1') continue;
      if (d.querySelector('.w-70 nav')) continue;
      if (!d.hasAttribute('data-dialog-content')) continue;
      var txt = (d.textContent || '').replace(/\s+/g, ' ').trim();
      if (/^(Dialog )?(加载中|Loading|載入中|読み込み中|불러오는 중|Загрузка|Завантаження)$/i.test(txt)) {
        loading = d;
        break;
      }
    }
    if (!loading) {
      settingsLoadingSince = 0;
      settingsLoadingRetried = false;
      return;
    }
    if (!settingsLoadingSince) {
      settingsLoadingSince = Date.now();
      return;
    }
    if (!settingsLoadingRetried && Date.now() - settingsLoadingSince > 3500) {
      settingsLoadingRetried = true;
      var closeBtn = loading.querySelector(':scope > button');
      if (closeBtn) closeBtn.click();
      setTimeout(function () {
        try {
          if (window.api && window.api.system && window.api.system.openSettings) window.api.system.openSettings();
        } catch (e) {}
      }, 350);
    }
  }

  /* ---------- fixed top-right window controls ---------- */
  function syncWindowControlIcons() {
    var wrap = document.getElementById('fm-window-controls');
    if (!wrap) return;
    var header = document.querySelector('.player-shell header');
    var live = header ? header.querySelectorAll('.window-control-button') : [];
    if (live.length < 3) live = document.querySelectorAll('.fm-orig-window-controls .window-control-button');
    var clones = wrap.querySelectorAll('.fm-wc-btn');
    for (var i = 0; i < clones.length && i < live.length; i++) {
      var html = live[i].innerHTML;
      if (clones[i].innerHTML !== html) clones[i].innerHTML = html;
      var dis = !!live[i].disabled;
      if (clones[i].disabled !== dis) clones[i].disabled = dis;
    }
  }
  function setupWindowControls() {
    var header = document.querySelector('.player-shell header');
    if (!header) return;
    var origButtons = header.querySelectorAll('.window-control-button');
    if (origButtons.length < 3) return;
    var all = document.querySelectorAll('.window-control-button');
    for (var i = 0; i < all.length; i++) {
      var p = all[i].parentElement;
      if (!p) continue;
      if (!p.classList.contains('fm-orig-window-controls')) p.classList.add('fm-orig-window-controls');
      if (!p.__fmWcObserved) {
        p.__fmWcObserved = true;
        try {
          new MutationObserver(syncWindowControlIcons).observe(p, { childList: true, subtree: true, attributes: true });
        } catch (e) {}
      }
    }
    if (document.getElementById('fm-window-controls')) {
      syncWindowControlIcons();
      return;
    }
    var wrap = document.createElement('div');
    wrap.id = 'fm-window-controls';
    wrap.className = 'app-no-drag';
    for (var j = 0; j < 3; j++) {
      (function (idx) {
        var src = origButtons[idx];
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'fm-wc-btn' + (idx === 2 ? ' fm-wc-close' : '');
        btn.innerHTML = src.innerHTML;
        btn.setAttribute('aria-label', src.getAttribute('aria-label') || ['minimize', 'maximize', 'close'][idx]);
        btn.addEventListener('click', function (e) {
          e.preventDefault();
          e.stopPropagation();
          var headerNow = document.querySelector('.player-shell header');
          var live = headerNow ? headerNow.querySelectorAll('.window-control-button') : [];
          if (live.length < 3) live = document.querySelectorAll('.fm-orig-window-controls .window-control-button');
          var target = live[idx] || document.querySelectorAll('.window-control-button')[idx];
          if (target) target.click();
        });
        wrap.appendChild(btn);
      })(j);
    }
    (document.body || root).appendChild(wrap);
    syncWindowControlIcons();
  }

  /* ---------- mobile bottom navigation + drawer ---------- */
  var MOBILE_NAV_FALLBACK = {
    'zh-CN': ['首页', '音乐库', '我喜欢的音乐', '下载管理', '更多'],
    'zh-TW': ['首頁', '音樂庫', '我喜歡的音樂', '下載管理', '更多'],
    'en-US': ['Home', 'Library', 'Liked', 'Downloads', 'More'],
    'ja-JP': ['ホーム', 'ライブラリ', 'お気に入り', 'ダウンロード', 'その他'],
    'ko-KR': ['홈', '라이브러리', '좋아요', '다운로드', '더보기'],
    'ru-RU': ['Главная', 'Медиатека', 'Мне нравится', 'Загрузки', 'Ещё'],
    'uk-UA': ['Головна', 'Медіатека', 'Вподобані', 'Завантаження', 'Ще'],
    'de-DE': ['Start', 'Bibliothek', 'Favoriten', 'Downloads', 'Mehr'],
  };
  var MOBILE_NAV_ICONS = {
    '/': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/></svg>',
    '/library': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>',
    '/liked': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/></svg>',
    '/download': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" x2="12" y1="15" y2="3"/></svg>',
    more: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="4" x2="20" y1="6" y2="6"/><line x1="4" x2="20" y1="12" y2="12"/><line x1="4" x2="20" y1="18" y2="18"/></svg>',
  };
  var MOBILE_NAV_KEYS = ['/', '/library', '/liked', '/download', 'more'];
  function mobileNavLocale() {
    var l = root.getAttribute('lang') || navigator.language || 'zh-CN';
    if (MOBILE_NAV_FALLBACK[l]) return l;
    if (/^zh/i.test(l)) return /TW|HK/i.test(l) ? 'zh-TW' : 'zh-CN';
    if (/^en/i.test(l)) return 'en-US';
    if (/^ja/i.test(l)) return 'ja-JP';
    if (/^ko/i.test(l)) return 'ko-KR';
    if (/^ru/i.test(l)) return 'ru-RU';
    if (/^uk/i.test(l)) return 'uk-UA';
    if (/^de/i.test(l)) return 'de-DE';
    return 'zh-CN';
  }
  function closeMobileDrawer() {
    if (root.classList.contains('fm-nav-open')) root.classList.remove('fm-nav-open');
  }
  function setupMobileNav() {
    if (!document.body) return;
    var backdrop = document.getElementById('fm-nav-backdrop');
    if (!backdrop) {
      backdrop = document.createElement('div');
      backdrop.id = 'fm-nav-backdrop';
      backdrop.addEventListener('click', closeMobileDrawer);
      document.body.appendChild(backdrop);
    }
    if (document.getElementById('fm-mobile-nav')) return;
    var nav = document.createElement('nav');
    nav.id = 'fm-mobile-nav';
    nav.setAttribute('aria-label', 'Primary');
    for (var i = 0; i < MOBILE_NAV_KEYS.length; i++) {
      (function (key) {
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'fm-mnav-item';
        btn.setAttribute('data-key', key);
        var icon = document.createElement('span');
        icon.className = 'fm-mnav-icon';
        icon.innerHTML = MOBILE_NAV_ICONS[key];
        var label = document.createElement('span');
        label.className = 'fm-mnav-label';
        btn.appendChild(icon);
        btn.appendChild(label);
        btn.addEventListener('click', function (e) {
          e.preventDefault();
          e.stopPropagation();
          if (key === 'more') {
            root.classList.toggle('fm-nav-open');
            return;
          }
          closeMobileDrawer();
          var target = document.querySelector('.player-shell > aside nav [data-menu-key="' + key + '"]');
          if (target) target.click();
          else location.hash = '#' + key;
        });
        nav.appendChild(btn);
      })(MOBILE_NAV_KEYS[i]);
    }
    document.body.appendChild(nav);
  }
  function syncMobileNavLabels() {
    var nav = document.getElementById('fm-mobile-nav');
    if (!nav) return;
    var fb = MOBILE_NAV_FALLBACK[mobileNavLocale()] || MOBILE_NAV_FALLBACK['zh-CN'];
    var btns = nav.querySelectorAll('.fm-mnav-item');
    for (var i = 0; i < btns.length; i++) {
      var key = btns[i].getAttribute('data-key');
      var label = btns[i].querySelector('.fm-mnav-label');
      var text = '';
      if (key !== 'more') {
        var orig = document.querySelector('.player-shell > aside nav [data-menu-key="' + key + '"] span.flex-1');
        if (orig && orig.textContent.trim()) text = orig.textContent.trim();
      }
      if (!text) text = fb[i];
      if (label && label.textContent !== text) label.textContent = text;
    }
  }
  function syncMobileNavActive() {
    var nav = document.getElementById('fm-mobile-nav');
    if (!nav) return;
    var hash = (location.hash || '').replace(/^#/, '') || '/';
    if (hash.indexOf('?') >= 0) hash = hash.split('?')[0];
    var btns = nav.querySelectorAll('.fm-mnav-item');
    for (var i = 0; i < btns.length; i++) {
      var key = btns[i].getAttribute('data-key');
      var active = false;
      if (key === '/') active = hash === '/' || hash === '';
      else if (key !== 'more') active = hash === key || hash.indexOf(key + '/') === 0;
      btns[i].classList.toggle('is-active', active);
    }
  }
  function applyPlayerPosition() {
    var pos = 'auto';
    try {
      var appEl = document.querySelector('#app');
      var vueApp = appEl && appEl.__vue_app__;
      var pinia = vueApp && vueApp.config && vueApp.config.globalProperties && vueApp.config.globalProperties.$pinia;
      var store = pinia && pinia._s && pinia._s.get ? pinia._s.get('settings') : null;
      if (store && store.appearance && store.appearance.playerPosition) pos = store.appearance.playerPosition;
    } catch (e) {}
    if (pos !== 'auto' && pos !== 'right' && pos !== 'left' && pos !== 'bottom') pos = 'auto';
    if (root.getAttribute('data-fm-player-pos') !== pos) root.setAttribute('data-fm-player-pos', pos);
  }
  function applySidebarMode() {
    var expanded = false;
    try {
      var appEl = document.querySelector('#app');
      var vueApp = appEl && appEl.__vue_app__;
      var pinia = vueApp && vueApp.config && vueApp.config.globalProperties && vueApp.config.globalProperties.$pinia;
      var store = pinia && pinia._s && pinia._s.get ? pinia._s.get('settings') : null;
      if (store && store.appearance && store.appearance.sidebarExpanded === true) expanded = true;
    } catch (e) {}
    if (expanded) root.setAttribute('data-fm-sidebar-expanded', '1');
    else if (root.hasAttribute('data-fm-sidebar-expanded')) root.removeAttribute('data-fm-sidebar-expanded');
  }
  function syncMobileShell() {
    setupWindowControls();
    setupMobileNav();
    syncMobileNavLabels();
    syncMobileNavActive();
    applyPlayerPosition();
    applySidebarMode();
  }
  function setupMobileBindings() {
    if (window.__fmMobileBindings) return;
    window.__fmMobileBindings = true;
    window.addEventListener('hashchange', function () {
      syncMobileNavActive();
      closeMobileDrawer();
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') closeMobileDrawer();
    });
  }

  /* ---------- full player cover-mode actions + mini player like button ---------- */
  var FM_COVER_TEXT = {
    'zh-CN': { like: '点赞', liked: '已赞', share: '分享', equalizer: '均衡器', copied: '已复制分享链接', copyFail: '复制失败', unsupported: '当前歌曲不支持点赞' },
    'zh-TW': { like: '按讚', liked: '已讚', share: '分享', equalizer: '等化器', copied: '已複製分享連結', copyFail: '複製失敗', unsupported: '目前歌曲不支援按讚' },
    'en-US': { like: 'Like', liked: 'Liked', share: 'Share', equalizer: 'Equalizer', copied: 'Share link copied', copyFail: 'Copy failed', unsupported: 'This track cannot be liked' },
    'ja-JP': { like: 'いいね', liked: 'いいね済み', share: 'シェア', equalizer: 'イコライザー', copied: '共有リンクをコピーしました', copyFail: 'コピーに失敗しました', unsupported: 'この曲はいいねできません' },
    'ko-KR': { like: '좋아요', liked: '좋아요됨', share: '공유', equalizer: '이퀄라이저', copied: '공유 링크가 복사되었습니다', copyFail: '복사 실패', unsupported: '이 곡은 좋아요할 수 없습니다' },
    'ru-RU': { like: 'Нравится', liked: 'Понравилось', share: 'Поделиться', equalizer: 'Эквалайзер', copied: 'Ссылка скопирована', copyFail: 'Не удалось скопировать', unsupported: 'Эту песню нельзя отметить' },
    'uk-UA': { like: 'Вподобати', liked: 'Вподобано', share: 'Поділитися', equalizer: 'Еквалайзер', copied: 'Посилання скопійовано', copyFail: 'Не вдалося скопіювати', unsupported: 'Цю пісню не можна вподобати' }
  };
  var fmStores = null;
  var fmStoresLoading = false;
  var fmSnackTimer = 0;
  function loadFmStores() {
    if (fmStores || fmStoresLoading) return;
    fmStoresLoading = true;
    try {
      Promise.all([
        import(new URL('./assets/player-DOEq9p-B.js', location.href).href),
        import(new URL('./assets/media-C_OGckmc.js', location.href).href)
      ]).then(function (mods) {
        fmStores = { pm: mods[0], mm: mods[1], media: mods[1].t(), fav: mods[0].mt(), i18n: mods[0].ht };
        try {
          if (fmStores.media && typeof fmStores.media.$subscribe === 'function') {
            fmStores.media.$subscribe(function () { syncFmLikeUi(); });
          }
        } catch (e) {}
        syncFmLikeUi();
      }).catch(function () { fmStoresLoading = false; });
    } catch (e) { fmStoresLoading = false; }
  }
  function fmLocale() {
    if (fmStores && fmStores.i18n && fmStores.i18n.global) {
      var l = fmStores.i18n.global.locale;
      l = l && l.value ? l.value : l;
      if (FM_COVER_TEXT[l]) return l;
    }
    var lang = root.getAttribute('lang') || navigator.language || 'zh-CN';
    if (FM_COVER_TEXT[lang]) return lang;
    if (/^zh/i.test(lang)) return /TW|HK/i.test(lang) ? 'zh-TW' : 'zh-CN';
    if (/^en/i.test(lang)) return 'en-US';
    if (/^ja/i.test(lang)) return 'ja-JP';
    if (/^ko/i.test(lang)) return 'ko-KR';
    if (/^ru/i.test(lang)) return 'ru-RU';
    if (/^uk/i.test(lang)) return 'uk-UA';
    return 'en-US';
  }
  function fmText(key) {
    var loc = fmLocale();
    return (FM_COVER_TEXT[loc] && FM_COVER_TEXT[loc][key]) || FM_COVER_TEXT['en-US'][key];
  }
  function fmCurrentTrack() {
    try { return fmStores && fmStores.media ? fmStores.media.track : null; } catch (e) { return null; }
  }
  function fmTrackLiked(track) {
    try { return !!(fmStores && track && fmStores.fav && fmStores.fav.isLiked(track)); } catch (e) { return false; }
  }
  function fmSnackbar(text) {
    var el = document.getElementById('fm-snackbar');
    if (!el) {
      el = document.createElement('div');
      el.id = 'fm-snackbar';
      el.setAttribute('role', 'status');
      (document.body || root).appendChild(el);
    }
    el.textContent = text;
    el.classList.add('is-show');
    if (fmSnackTimer) clearTimeout(fmSnackTimer);
    fmSnackTimer = setTimeout(function () { el.classList.remove('is-show'); }, 1800);
  }
  function fmCopyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text);
    }
    return new Promise(function (resolve, reject) {
      try {
        var ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        (document.body || root).appendChild(ta);
        ta.select();
        document.execCommand('copy');
        ta.remove();
        resolve();
      } catch (e) { reject(e); }
    });
  }
  function fmShareTrack() {
    loadFmStores();
    var track = fmCurrentTrack();
    if (!track) return;
    var url = null;
    if (track.id) {
      if (track.source === 'netease') url = 'https://music.163.com/#/song?id=' + track.id;
      else if (track.source === 'qqmusic') url = 'https://y.qq.com/n/ryqq_v2/songDetail/' + track.id;
      else if (track.source === 'kugou') url = 'https://www.kugou.com/mixsong/' + track.id + '.html';
    }
    if (!url) {
      var artist = '';
      if (track.artists && track.artists.length) artist = track.artists.map(function (a) { return a.name; }).join(' / ');
      url = (track.title || '') + (artist ? ' - ' + artist : '');
    }
    fmCopyText(url).then(function () { fmSnackbar(fmText('copied')); }).catch(function () { fmSnackbar(fmText('copyFail')); });
  }
  function fmToggleLike() {
    loadFmStores();
    var track = fmCurrentTrack();
    if (!track || !fmStores) {
      setTimeout(fmToggleLike, 250);
      return;
    }
    var fav = fmStores.fav;
    if (!fav.isSupported(track)) { fmSnackbar(fmText('unsupported')); return; }
    Promise.resolve(fav.toggle(track)).then(function () { syncFmLikeUi(); }).catch(function () {});
  }
  function fmOpenEqualizer() {
    var open = function () {
      var footer = document.querySelector('#app > div.fixed.bottom-0 footer');
      if (!footer) return;
      var extra = footer.querySelector(':scope > div.relative > div:last-child');
      var btns = extra ? extra.querySelectorAll('button') : [];
      if (!btns.length) return;
      btns[btns.length - 1].click();
      setTimeout(function () {
        var title = '';
        try { title = fmStores.i18n.global.t('equalizer.title'); } catch (e) {}
        var items = document.querySelectorAll('[role="menuitem"]');
        for (var i = 0; i < items.length; i++) {
          var txt = (items[i].textContent || '').trim();
          if ((title && txt === title) || /均衡器|等化器|Equalizer|イコライザー|이퀄라이저|Эквалайзер/i.test(txt)) {
            items[i].click();
            return;
          }
        }
      }, 180);
    };
    if (fmStores) open();
    else { loadFmStores(); setTimeout(open, 260); }
  }
  function fmBuildCoverActions() {
    var row = document.createElement('div');
    row.id = 'fm-cover-actions';
    row.className = 'fm-cover-actions';
    var heart = '<svg class="fm-ic-off" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/></svg><svg class="fm-ic-on" viewBox="0 0 24 24" fill="currentColor"><path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/></svg>';
    var share = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M18 16.08c-.76 0-1.44.3-1.96.77L8.91 12.7c.05-.23.09-.46.09-.7s-.04-.47-.09-.7l7.05-4.11c.54.5 1.25.81 2.04.81 1.66 0 3-1.34 3-3s-1.34-3-3-3-3 1.34-3 3c0 .24.04.47.09.7L8.04 9.81C7.5 9.31 6.79 9 6 9c-1.66 0-3 1.34-3 3s1.34 3 3 3c.79 0 1.5-.31 2.04-.81l7.12 4.16c-.05.21-.08.43-.08.65 0 1.61 1.31 2.92 2.92 2.92s2.92-1.31 2.92-2.92-1.31-2.92-2.92-2.92z"/></svg>';
    var eq = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 5H3m9 14H3M14 3v4m2 10v4m5-9h-9m9 7h-5m5-14h-7m-6 5v4m0-2H3"/></svg>';
    row.innerHTML =
      '<button type="button" class="fm-cover-action fm-cover-like">' + heart + '<span class="fm-cover-label"></span></button>' +
      '<button type="button" class="fm-cover-action fm-cover-share">' + share + '<span class="fm-cover-label"></span></button>' +
      '<button type="button" class="fm-cover-action fm-cover-eq">' + eq + '<span class="fm-cover-label"></span></button>';
    row.querySelector('.fm-cover-like').addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); fmToggleLike(); });
    row.querySelector('.fm-cover-share').addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); fmShareTrack(); });
    row.querySelector('.fm-cover-eq').addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); fmOpenEqualizer(); });
    return row;
  }
  function syncFmLikeUi() {
    var row = document.getElementById('fm-cover-actions');
    var mini = document.querySelector('.fm-mini-like');
    var track = fmCurrentTrack();
    var liked = fmTrackLiked(track);
    if (row) {
      var lb = row.querySelector('.fm-cover-like');
      if (lb) {
        lb.classList.toggle('is-liked', liked);
        lb.setAttribute('aria-pressed', liked ? 'true' : 'false');
        var lbl = lb.querySelector('.fm-cover-label');
        if (lbl) lbl.textContent = fmText(liked ? 'liked' : 'like');
        lb.setAttribute('aria-label', fmText(liked ? 'liked' : 'like'));
      }
      var sh = row.querySelector('.fm-cover-share .fm-cover-label');
      if (sh) sh.textContent = fmText('share');
      var eq = row.querySelector('.fm-cover-eq .fm-cover-label');
      if (eq) eq.textContent = fmText('equalizer');
    }
    if (mini) {
      mini.setAttribute('aria-pressed', liked ? 'true' : 'false');
      mini.setAttribute('aria-label', fmText(liked ? 'liked' : 'like'));
      mini.setAttribute('title', fmText(liked ? 'liked' : 'like'));
    }
  }
  function ensureFmUi() {
    var footer = document.querySelector('#app > div.fixed.bottom-0 footer');
    if (footer) {
      var infoBlock = footer.querySelector(':scope > div.relative > div:nth-child(2)');
      var swap = infoBlock ? infoBlock.querySelector('button .s-icon-swap') : null;
      var mbtn = swap ? swap.closest('button') : null;
      var prev = footer.querySelectorAll('.fm-mini-like');
      for (var j = 0; j < prev.length; j++) {
        if (prev[j] !== mbtn) prev[j].classList.remove('fm-mini-like');
      }
      if (mbtn) mbtn.classList.add('fm-mini-like');
    }
    var panel = document.querySelector('.player-panel');
    var visible = panel && !(panel.style && panel.style.display === 'none');
    if (visible) {
      var mid = null;
      for (var i = 0; i < panel.children.length; i++) {
        if ((panel.children[i].getAttribute('class') || '').indexOf('top-14') >= 0) { mid = panel.children[i]; break; }
      }
      var col = mid && mid.children[0];
      if (col && col.className && col.className.indexOf('left-0') >= 0 && col.className.indexOf('w-[45%]') < 0) {
        var wrap = col.querySelector('div.absolute.top-full');
        var info = wrap && wrap.firstElementChild;
        if (info) {
          var existing = info.querySelector(':scope > #fm-cover-actions');
          if (!existing) {
            var old = document.getElementById('fm-cover-actions');
            if (old) old.remove();
            info.appendChild(fmBuildCoverActions());
          }
        }
      }
    }
    if (footer || visible) loadFmStores();
    syncFmLikeUi();
  }

  /* ---------- boot ---------- */
  function boot() {
    apply();
    setupMobileBindings();
    try {
      new MutationObserver(scheduleApply).observe(root, {
        attributes: true,
        attributeFilter: ['style', 'class', 'data-appearance-style'],
      });
    } catch (e) {}
    if (window.matchMedia) {
      try {
        window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', scheduleApply);
      } catch (e) {}
    }
    try {
      new MutationObserver(scheduleScan).observe(document.body, { childList: true, subtree: true });
    } catch (e) {}
    var tries = 0;
    (function waitForApp() {
      if (document.querySelector('#app .player-shell') || ++tries > 160) {
        forceLayoutDefault();
        syncMobileShell();
        scheduleScan();
        setTimeout(forceLayoutDefault, 800);
        setTimeout(forceLayoutDefault, 2000);
        setTimeout(warmSettings, 900);
        return;
      }
      setTimeout(waitForApp, 250);
    })();
    document.addEventListener('click', function () {
      setTimeout(forceLayoutDefault, 60);
      scheduleScan();
    }, true);
    setInterval(watchSettingsLoading, 1000);
  }

  window.__materialYou = {
    apply: apply,
    setSeed: setSeed,
    clearSeed: function () { setSeed(null); },
    getScheme: function () { return currentScheme; },
    hueOf: function (hex) { return hueOfRgb(hexToRgb(hex)); },
    forceLayoutDefault: forceLayoutDefault,
    applyPlayerPosition: applyPlayerPosition,
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true });
  else boot();
})();

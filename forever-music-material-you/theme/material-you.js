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

  /* ---------- read the app's live inline palette ---------- */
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
    var coverNames = ['--s-cover-base', '--s-cover'];
    for (var c = 0; c < coverNames.length; c++) {
      var coverTri = parseTriplet(inlineVar(coverNames[c]));
      if (!coverTri) continue;
      var coverLab = rgbToLab(coverTri[0], coverTri[1], coverTri[2]);
      var coverChroma = Math.hypot(coverLab[1], coverLab[2]);
      if (coverChroma > 8) {
        return (Math.atan2(coverLab[2], coverLab[1]) * 180 / Math.PI + 360) % 360;
      }
    }
    var best = null;
    var names = ['--s-primary', '--s-primary-container'];
    for (var i = 0; i < names.length; i++) {
      var tri = parseTriplet(inlineVar(names[i]));
      if (!tri) continue;
      var lab = rgbToLab(tri[0], tri[1], tri[2]);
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

  function processAbout(dialog, content) {
    if (!content) return;
    var allText = content.textContent || '';
    // Only apply when the about page is rendered (creator logins are language-independent).
    if (allText.indexOf('liu7pro') === -1 && allText.indexOf('szyiye') === -1 && allText.indexOf('cangqiongya') === -1 && allText.indexOf('weilanlh') === -1) {
      return;
    }
    hideAboutSection(content, HIDE_TITLES);
    addGithubButton(content);
  }

  function enhanceSettings(dialog) {
    var isNew = dialog.getAttribute('data-fm-settings') !== '1';
    if (isNew) dialog.setAttribute('data-fm-settings', '1');
    var sidebar = dialog.querySelector('.w-70');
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
    if (isNew) {
      addBackButton(dialog, sidebar);
    }
    var backLabel = sidebar.querySelector('.fm-settings-back span');
    if (backLabel) {
      var nextBack = PS().back;
      if (backLabel.textContent !== nextBack) backLabel.textContent = nextBack;
    }
    var content = right.querySelector('.animate-fade-in') || right.firstElementChild;
    if (content && content !== palettePanel && content.getAttribute('data-fm-settings-content') !== '1') {
      content.setAttribute('data-fm-settings-content', '1');
    }
    if (!palettePanel) {
      palettePanel = createPalettePanel();
    }
    if (!right.querySelector('[data-fm-palette-panel]')) {
      right.appendChild(palettePanel);
    }
    var nav = sidebar.querySelector('nav');
    if (nav && !nav.querySelector('[data-fm-nav="palette"]')) {
      var item = document.createElement('div');
      item.className =
        'relative flex items-center rounded-lg cursor-pointer select-none overflow-hidden whitespace-nowrap transition-[background-color,color,height,padding] duration-250 h-10.5 px-3 text-sm gap-3';
      item.setAttribute('data-fm-nav', 'palette');
      item.setAttribute('role', 'button');
      item.setAttribute('tabindex', '0');
      item.innerHTML = paletteIcon + '<span class="flex-1 min-w-0 truncate transition-opacity duration-300 opacity-100">配色方案</span>';
      var anchor = null;
      var kids = nav.children;
      for (var i = 0; i < kids.length; i++) {
        var txt = (kids[i].textContent || '').trim();
        if (txt === '外观设置' || txt === 'Appearance' || txt === '外觀設定' || txt === '外観' || txt === '모양' || txt === 'Внешний вид' || txt === 'Зовнішній вигляд') {
          anchor = kids[i];
          break;
        }
      }
      if (anchor && anchor.nextSibling) nav.insertBefore(item, anchor.nextSibling);
      else if (anchor) nav.appendChild(item);
      else nav.appendChild(item);
      item.addEventListener('keydown', function (ev) {
        if (ev.key === 'Enter' || ev.key === ' ') {
          ev.preventDefault();
          enterPalette(dialog);
        }
      });
      if (dialog.getAttribute('data-fm-panel') === 'palette') item.classList.add('fm-nav-active');
    }
    if (nav && nav.getAttribute('data-fm-nav-bound') !== '1') {
      nav.setAttribute('data-fm-nav-bound', '1');
      nav.addEventListener(
        'click',
        function (ev) {
          var paletteItem = ev.target && ev.target.closest ? ev.target.closest('[data-fm-nav="palette"]') : null;
          if (paletteItem) {
            ev.preventDefault();
            ev.stopPropagation();
            enterPalette(dialog);
            return;
          }
          exitPalette(dialog);
        },
        true
      );
    }
    if (dialog.getAttribute('data-fm-panel') !== 'palette') {
      processAbout(dialog, content);
    }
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
      if (settings) {
        if (settings.appearance && settings.appearance.layoutMode !== 'default') {
          settings.appearance.layoutMode = 'default';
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

  var scanQueued = false;
  var lastForceScan = 0;
  function scheduleScan() {
    if (scanQueued) return;
    scanQueued = true;
    Promise.resolve().then(function () {
      scanQueued = false;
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
    });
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

  /* ---------- boot ---------- */
  function boot() {
    apply();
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
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true });
  else boot();
})();

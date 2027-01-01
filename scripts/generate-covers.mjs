#!/usr/bin/env node
/**
 * ForeverMusic 原创封面生成器（SVG 矢量 + 颗粒质感，全部离线可用）。
 * 用法：node scripts/generate-covers.mjs
 * 输出：src/renderer/public/covers/*.svg
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'src/renderer/public/covers');
mkdirSync(OUT, { recursive: true });

const SERIF = "'Noto Serif CJK SC','Noto Serif SC','Songti SC','SimSun',Georgia,serif";
const SANS = "'Noto Sans CJK SC','Noto Sans SC','PingFang SC','Microsoft YaHei',Helvetica,Arial,sans-serif";

function esc(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function T(x, y, str, o = {}) {
  const {
    size = 40,
    fill = '#fff',
    family = SERIF,
    weight = 700,
    anchor = 'start',
    spacing = 0,
    opacity = 1,
    transform = '',
    letter = '',
  } = o;
  return `<text x="${x}" y="${y}" font-family="${family}" font-size="${size}" font-weight="${weight}" fill="${fill}" text-anchor="${anchor}" letter-spacing="${spacing}" opacity="${opacity}"${transform ? ` transform="${transform}"` : ''}${letter ? ` style="paint-order:stroke"` : ''}>${esc(str)}</text>`;
}

function svg(body, bg, seed = 3, grainOpacity = 0.34) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 600" width="600" height="600">
<defs>
  <filter id="grain" x="0" y="0" width="100%" height="100%">
    <feTurbulence type="fractalNoise" baseFrequency="0.82" numOctaves="3" seed="${seed}" stitchTiles="stitch" result="n"/>
    <feColorMatrix in="n" type="saturate" values="0"/>
  </filter>
  <filter id="soft" x="-20%" y="-20%" width="140%" height="140%">
    <feGaussianBlur stdDeviation="18"/>
  </filter>
</defs>
<rect width="600" height="600" fill="${bg}"/>
${body}
<rect width="600" height="600" filter="url(#grain)" opacity="${grainOpacity}" style="mix-blend-mode:soft-light"/>
</svg>
`;
}

function dots(pts, fill) {
  return pts.map(([x, y, r = 2.2, o = 0.85]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" opacity="${o}"/>`).join('');
}

const covers = {};

// 01 归途有声 · 林屿
covers['cover-guitusheng.svg'] = svg(
  `
  <circle cx="408" cy="220" r="132" fill="#C8613D"/>
  <circle cx="408" cy="220" r="156" fill="none" stroke="#2C2A21" stroke-width="1.4" opacity=".35" stroke-dasharray="2 7"/>
  <path d="M0 352 C120 322 210 356 318 340 C418 326 512 300 600 330 L600 600 L0 600 Z" fill="#8A8A61"/>
  <path d="M0 404 C140 372 252 408 372 388 C470 372 536 366 600 380 L600 600 L0 600 Z" fill="#5C6247"/>
  <path d="M0 468 C150 438 268 470 388 452 C486 438 550 438 600 448 L600 600 L0 600 Z" fill="#3B3F2E"/>
  <path d="M286 600 C280 540 332 502 322 462 C314 430 286 418 306 392 L326 392 C306 420 340 432 350 466 C364 512 334 544 354 600 Z" fill="#EDE0C5" opacity=".94"/>
  <path d="M415 370 L415 300 M415 318 L432 306 M415 332 L400 320" stroke="#2C2A21" stroke-width="2.4" stroke-linecap="round" opacity=".7"/>
  ${T(46, 64, 'FOREVER SOUNDS · 2025', { size: 12, family: SANS, fill: '#2C2A21', weight: 600, spacing: 3.2, opacity: 0.72 })}
  ${T(44, 150, '归途有声', { size: 82, fill: '#26241D', spacing: 4 })}
  ${T(48, 190, '林屿 / LIN YU', { size: 17, family: SANS, fill: '#3A3728', weight: 600, spacing: 4, opacity: 0.85 })}
  <line x1="48" y1="212" x2="190" y2="212" stroke="#26241D" stroke-width="1.4" opacity=".55"/>
  ${T(48, 556, 'HOME IS A SOUND', { size: 12, family: SANS, fill: '#EDE0C5', weight: 600, spacing: 4, opacity: 0.82 })}
  ${T(552, 556, '01', { size: 13, family: SANS, fill: '#EDE0C5', weight: 600, anchor: 'end', opacity: 0.72 })}
  `,
  '#EFE2C9',
  5,
  0.42,
);

// 02 夜航星图 · 苏晚晴
covers['cover-yehang.svg'] = svg(
  `
  <g transform="rotate(-24 330 272)">
    <ellipse cx="330" cy="272" rx="250" ry="118" fill="none" stroke="#8F95E8" stroke-width="1.5" opacity=".65"/>
    <ellipse cx="330" cy="272" rx="190" ry="86" fill="none" stroke="#8F95E8" stroke-width="1.2" opacity=".42"/>
    <ellipse cx="330" cy="272" rx="304" ry="150" fill="none" stroke="#F2C56B" stroke-width="1.2" opacity=".32" stroke-dasharray="3 8"/>
  </g>
  <circle cx="388" cy="250" r="72" fill="#F2C56B"/>
  <circle cx="362" cy="232" r="72" fill="#1A1E43" opacity=".92"/>
  <circle cx="388" cy="250" r="92" fill="none" stroke="#F2C56B" stroke-width="1" opacity=".35"/>
  ${dots([[78, 92, 2.4, 0.9], [140, 158, 1.8, 0.7], [214, 86, 2.8, 0.95], [268, 142, 1.6, 0.6], [472, 96, 2.2, 0.8], [530, 172, 1.7, 0.65], [86, 318, 2, 0.7], [504, 330, 2.4, 0.8], [184, 258, 1.5, 0.55], [442, 62, 1.6, 0.6], [112, 214, 2.6, 0.9]], '#ECE7DC')}
  <polyline points="78,132 140,108 206,148 258,120 312,166" fill="none" stroke="#ECE7DC" stroke-width="1" opacity=".45"/>
  <circle cx="78" cy="132" r="4.5" fill="#ECE7DC"/><circle cx="140" cy="108" r="3" fill="#ECE7DC"/><circle cx="206" cy="148" r="3.6" fill="#ECE7DC"/><circle cx="258" cy="120" r="2.6" fill="#ECE7DC"/><circle cx="312" cy="166" r="4" fill="#ECE7DC"/>
  ${T(48, 72, 'SU WANQING', { size: 12, family: SANS, fill: '#ECE7DC', weight: 600, spacing: 5, opacity: 0.7 })}
  ${T(46, 462, '夜航星图', { size: 86, fill: '#ECE7DC', spacing: 4 })}
  ${T(50, 504, 'NIGHT FLIGHT ATLAS', { size: 13, family: SANS, fill: '#F2C56B', weight: 600, spacing: 4.2 })}
  <line x1="50" y1="524" x2="552" y2="524" stroke="#ECE7DC" stroke-width="1" opacity=".28"/>
  ${T(50, 552, '苏晚晴 · 2025', { size: 15, family: SANS, fill: '#ECE7DC', weight: 500, spacing: 2, opacity: 0.82 })}
  ${T(552, 552, '02', { size: 12, family: SANS, fill: '#ECE7DC', anchor: 'end', opacity: 0.6 })}
  `,
  '#171B3D',
  11,
  0.3,
);

// 03 旧巷口 · 陈默
covers['cover-jiuxiang.svg'] = svg(
  `
  <polygon points="330,600 600,600 600,170 470,120" fill="#D8C3A4" opacity=".55"/>
  <path d="M330 600 L330 258 C330 160 448 160 448 258 L448 600 Z" fill="#B75D3F"/>
  <path d="M358 600 L358 276 C358 210 420 210 420 276 L420 600 Z" fill="#274F49"/>
  <path d="M358 600 L358 276 C358 210 420 210 420 276 L420 600 Z" fill="none" stroke="#1C3834" stroke-width="4" opacity=".5"/>
  <rect x="330" y="566" width="140" height="20" rx="3" fill="#8D4A34"/>
  <rect x="318" y="586" width="164" height="14" rx="3" fill="#7A3F2D"/>
  <circle cx="408" cy="420" r="5" fill="#E9C97E"/>
  <path d="M490 600 L490 430 L524 430 L524 600 Z" fill="#8C4532"/>
  <path d="M507 430 C470 390 480 350 507 322 C534 350 544 390 507 430 Z" fill="#4F5C40"/>
  <path d="M507 430 C478 402 470 374 484 352 M507 430 C532 402 542 378 530 356 M507 424 L507 356" stroke="#2F3A29" stroke-width="2.2" fill="none" opacity=".65"/>
  <rect x="476" y="428" width="62" height="16" rx="4" fill="#6A3A2A"/>
  <circle cx="106" cy="118" r="52" fill="none" stroke="#2D231D" stroke-width="1.3" opacity=".35"/>
  <circle cx="106" cy="118" r="36" fill="none" stroke="#2D231D" stroke-width="1.3" opacity=".22"/>
  ${T(48, 88, 'CHEN MO · 2024', { size: 12, family: SANS, fill: '#2D231D', weight: 600, spacing: 4, opacity: 0.65 })}
  ${T(42, 258, '旧巷口', { size: 92, fill: '#2D231D', spacing: 4 })}
  ${T(48, 302, 'OLD ALLEY', { size: 14, family: SANS, fill: '#8D4A34', weight: 700, spacing: 5 })}
  <line x1="48" y1="326" x2="238" y2="326" stroke="#2D231D" stroke-width="1.4" opacity=".5"/>
  ${T(48, 360, '雨停之前，我们在巷口等一场晴天。', { size: 14, family: SANS, fill: '#3A2C24', weight: 500, opacity: 0.8 })}
  ${T(48, 558, '03', { size: 13, family: SANS, fill: '#EFE1C8', weight: 600, opacity: 0.85 })}
  `,
  '#E5D3B6',
  17,
  0.4,
);

// 04 午后三点半 · 夏之绘
covers['cover-wuhou.svg'] = svg(
  `
  <rect x="0" y="404" width="600" height="196" fill="#2F8899"/>
  <path d="M0 404 C70 384 130 422 200 402 S330 380 400 402 S530 424 600 400 L600 420 L0 420 Z" fill="#F4E4C1" opacity=".55"/>
  <path d="M0 470 C82 446 140 486 222 464 S362 442 440 466 S548 484 600 462 L600 480 C540 500 470 486 400 482 S250 504 170 490 S60 504 0 488 Z" fill="#F4E4C1" opacity=".28"/>
  <path d="M0 536 C90 512 156 550 240 530 S396 508 470 530 S558 544 600 528 L600 546 C540 564 470 552 392 550 S230 570 150 556 S56 566 0 552 Z" fill="#F4E4C1" opacity=".22"/>
  <circle cx="468" cy="126" r="86" fill="#F2C84B"/>
  <g transform="translate(190 292)">
    <path d="M-140 0 A140 140 0 0 1 140 0 Z" fill="#EE8A5B"/>
    <path d="M-140 0 A140 140 0 0 1 140 0" fill="none" stroke="#F4E4C1" stroke-width="6"/>
    <path d="M0 0 L-105 -92 M0 0 L-52 -130 M0 0 L52 -130 M0 0 L105 -92 M0 0 L-140 0 M0 0 L140 0" stroke="#F4E4C1" stroke-width="4" opacity=".8"/>
    <circle cx="0" cy="0" r="10" fill="#F4E4C1"/>
    <rect x="-4" y="6" width="8" height="122" rx="4" fill="#F4E4C1"/>
  </g>
  <circle cx="106" cy="160" r="34" fill="none" stroke="#F4E4C1" stroke-width="2" opacity=".8"/>
  <circle cx="106" cy="160" r="22" fill="none" stroke="#F4E4C1" stroke-width="1.4" opacity=".5"/>
  ${T(46, 82, '03:30', { size: 58, family: SANS, fill: '#F4E4C1', weight: 800, spacing: -1.5 })}
  ${T(48, 112, 'PM · SUMMER TAPE', { size: 12, family: SANS, fill: '#F4E4C1', weight: 600, spacing: 4, opacity: 0.85 })}
  ${T(42, 500, '午后三点半', { size: 74, fill: '#F4E4C1', spacing: 3 })}
  ${T(46, 546, '夏之绘 / NATSUE · 2025', { size: 16, family: SANS, fill: '#F4E4C1', weight: 600, spacing: 2.4, opacity: 0.92 })}
  ${T(556, 80, '04', { size: 13, family: SANS, fill: '#1F5D6B', weight: 700, anchor: 'end' })}
  `,
  '#4FA9B7',
  23,
  0.36,
);

// 05 潮汐与回响 · 青禾乐队
covers['cover-chaoxi.svg'] = svg(
  `
  <circle cx="494" cy="140" r="72" fill="#EFE2C6"/>
  <circle cx="494" cy="140" r="92" fill="none" stroke="#EFE2C6" stroke-width="1.2" opacity=".3" stroke-dasharray="2 9"/>
  <path d="M0 310 C78 278 142 342 222 310 S372 274 456 310 S552 342 600 310 L600 600 L0 600 Z" fill="#2C7F82" opacity=".9"/>
  <path d="M0 368 C88 334 154 398 240 366 S392 330 476 366 S562 396 600 368 L600 600 L0 600 Z" fill="#59B4AC"/>
  <path d="M0 444 C92 410 164 474 252 442 S402 408 488 444 S566 470 600 446 L600 600 L0 600 Z" fill="#0D3D45"/>
  <path d="M0 522 C98 488 172 550 266 520 S422 488 506 522 S574 544 600 524 L600 600 L0 600 Z" fill="#082F37"/>
  <path d="M0 368 C88 334 154 398 240 366 S392 330 476 366 S562 396 600 368" fill="none" stroke="#EFE2C6" stroke-width="2.4" opacity=".65"/>
  <path d="M0 444 C92 410 164 474 252 442 S402 408 488 444 S566 470 600 446" fill="none" stroke="#EFE2C6" stroke-width="2" opacity=".4"/>
  <g transform="translate(152 376) rotate(-8)">
    <polygon points="0,0 88,24 0,48" fill="#E8825A"/>
    <polygon points="0,0 0,48 -20,54 4,48" fill="#B85D3C"/>
    <line x1="0" y1="0" x2="0" y2="-34" stroke="#EFE2C6" stroke-width="2.4"/>
  </g>
  ${T(48, 78, 'QINGHE BAND · 2025', { size: 12, family: SANS, fill: '#EFE2C6', weight: 600, spacing: 4, opacity: 0.8 })}
  ${T(42, 196, '潮汐与回响', { size: 68, fill: '#EFE2C6', spacing: 3 })}
  ${T(48, 236, 'TIDES & ECHOES', { size: 13, family: SANS, fill: '#59B4AC', weight: 700, spacing: 5 })}
  ${T(48, 566, '青禾乐队', { size: 20, fill: '#EFE2C6', weight: 600, spacing: 3 })}
  ${T(554, 566, '05', { size: 13, family: SANS, fill: '#EFE2C6', anchor: 'end', opacity: 0.7 })}
  `,
  '#104850',
  29,
  0.32,
);

// 06 夜班手记 · 南栀
covers['cover-yeban.svg'] = svg(
  `
  <rect x="286" y="96" width="268" height="332" rx="14" fill="#3A2947"/>
  <rect x="302" y="112" width="110" height="122" rx="5" fill="#F1B25F"/>
  <rect x="428" y="112" width="110" height="122" rx="5" fill="#F1B25F" opacity=".82"/>
  <rect x="302" y="250" width="110" height="122" rx="5" fill="#E07A9B" opacity=".78"/>
  <rect x="428" y="250" width="110" height="122" rx="5" fill="#F1B25F" opacity=".58"/>
  <path d="M302 112 H412 V170 C388 190 352 192 328 178 C316 170 306 158 302 148 Z" fill="#2A1B32" opacity=".45"/>
  <path d="M428 250 H538 V308 C512 328 478 330 452 316 C440 308 432 298 428 288 Z" fill="#2A1B32" opacity=".42"/>
  <rect x="286" y="92" width="268" height="340" rx="14" fill="none" stroke="#6C4E7A" stroke-width="5"/>
  <line x1="420" y1="96" x2="420" y2="428" stroke="#6C4E7A" stroke-width="5"/>
  <line x1="286" y1="244" x2="554" y2="244" stroke="#6C4E7A" stroke-width="5"/>
  <rect x="126" y="414" width="150" height="98" rx="16" fill="#F3E7D2"/>
  <path d="M276 436 C316 436 316 488 276 488" fill="none" stroke="#F3E7D2" stroke-width="16"/>
  <ellipse cx="201" cy="414" rx="75" ry="15" fill="#4A2B3F"/>
  <ellipse cx="201" cy="414" rx="62" ry="10" fill="#2B1827"/>
  <path d="M168 378 C152 356 182 348 168 324 M202 372 C186 350 216 342 202 318 M236 378 C220 356 250 348 236 324" fill="none" stroke="#F3E7D2" stroke-width="5" stroke-linecap="round" opacity=".62"/>
  <rect x="80" y="514" width="450" height="3" rx="1.5" fill="#6C4E7A" opacity=".65"/>
  ${T(48, 76, 'NIGHT SHIFT NOTES', { size: 12, family: SANS, fill: '#E07A9B', weight: 700, spacing: 4.4 })}
  ${T(44, 186, '夜班手记', { size: 82, fill: '#F3E7D2', spacing: 4 })}
  ${T(48, 228, '南栀 / NAN ZHI', { size: 16, family: SANS, fill: '#E9C97E', weight: 600, spacing: 3.2 })}
  ${T(48, 560, '04:00 AM · STILL AWAKE', { size: 12, family: SANS, fill: '#F3E7D2', weight: 600, spacing: 3.6, opacity: 0.72 })}
  ${T(554, 560, '06', { size: 13, family: SANS, fill: '#F3E7D2', anchor: 'end', opacity: 0.6 })}
  `,
  '#281A33',
  37,
  0.34,
);

// 07 透明频率 · 白鹿电台
covers['cover-touming.svg'] = svg(
  `
  <circle cx="196" cy="192" r="140" fill="#9BE8C8" opacity=".78"/>
  <circle cx="384" cy="232" r="152" fill="#62C4D6" opacity=".62" style="mix-blend-mode:screen"/>
  <circle cx="286" cy="372" r="120" fill="#E4F27A" opacity=".62" style="mix-blend-mode:screen"/>
  <circle cx="196" cy="192" r="140" fill="none" stroke="#F2EFE6" stroke-width="1.6" opacity=".55"/>
  <circle cx="384" cy="232" r="152" fill="none" stroke="#F2EFE6" stroke-width="1.6" opacity=".35"/>
  <circle cx="286" cy="372" r="120" fill="none" stroke="#F2EFE6" stroke-width="1.6" opacity=".45"/>
  <g stroke="#F2EFE6" fill="none" stroke-linecap="round" opacity=".85">
    <path d="M60 304 H142 L160 274 L184 336 L206 258 L230 322 L248 292 L266 304 H540" stroke-width="2"/>
    <path d="M60 328 H180 L198 312 L214 344 L236 300 L256 334 L278 318 L298 328 H540" stroke-width="1.2" opacity=".55"/>
    <path d="M60 350 H420" stroke-width="1" opacity=".35"/>
  </g>
  <g fill="none" stroke="#F2EFE6" stroke-width="1.2" opacity=".38">
    <circle cx="196" cy="192" r="176" stroke-dasharray="2 10"/>
    <circle cx="196" cy="192" r="214" stroke-dasharray="2 14"/>
  </g>
  ${T(48, 76, 'WHITE DEER RADIO', { size: 12, family: SANS, fill: '#9BE8C8', weight: 700, spacing: 4.6 })}
  ${T(44, 474, '透明频率', { size: 86, fill: '#F2EFE6', spacing: 4 })}
  ${T(48, 516, 'TRANSPARENT FREQUENCIES', { size: 12, family: SANS, fill: '#9BE8C8', weight: 600, spacing: 4 })}
  ${T(48, 558, '白鹿电台 · 2025', { size: 15, family: SANS, fill: '#F2EFE6', weight: 500, spacing: 2, opacity: 0.82 })}
  ${T(554, 558, '07', { size: 13, family: SANS, fill: '#F2EFE6', anchor: 'end', opacity: 0.6 })}
  `,
  '#1B2425',
  41,
  0.3,
);

// 08 Tokyo Afterglow · 星野遥
covers['cover-tokyo.svg'] = svg(
  `
  <rect x="0" y="0" width="600" height="196" fill="#F2956E"/>
  <rect x="0" y="196" width="600" height="118" fill="#F4B76C"/>
  <rect x="0" y="314" width="600" height="72" fill="#E76560"/>
  <circle cx="320" cy="306" r="122" fill="#FBE3B8"/>
  <g fill="#3A2140">
    <rect x="0" y="360" width="72" height="150"/>
    <rect x="84" y="330" width="48" height="180"/>
    <rect x="144" y="382" width="82" height="128"/>
    <rect x="238" y="350" width="44" height="160"/>
    <rect x="292" y="392" width="70" height="118"/>
    <rect x="376" y="342" width="54" height="168"/>
    <rect x="444" y="372" width="60" height="138"/>
    <rect x="516" y="320" width="84" height="190"/>
  </g>
  <g fill="#F6C873" opacity=".85">
    <rect x="20" y="388" width="7" height="9"/><rect x="38" y="388" width="7" height="9"/><rect x="20" y="410" width="7" height="9"/><rect x="38" y="422" width="7" height="9"/>
    <rect x="102" y="356" width="6" height="8"/><rect x="116" y="356" width="6" height="8"/><rect x="102" y="382" width="6" height="8"/><rect x="116" y="400" width="6" height="8"/>
    <rect x="168" y="404" width="7" height="8"/><rect x="190" y="404" width="7" height="8"/><rect x="168" y="428" width="7" height="8"/>
    <rect x="254" y="372" width="6" height="8"/><rect x="266" y="392" width="6" height="8"/><rect x="254" y="414" width="6" height="8"/>
    <rect x="314" y="414" width="7" height="8"/><rect x="334" y="414" width="7" height="8"/><rect x="334" y="436" width="7" height="8"/>
    <rect x="394" y="366" width="6" height="8"/><rect x="408" y="366" width="6" height="8"/><rect x="394" y="392" width="6" height="8"/>
    <rect x="462" y="396" width="7" height="8"/><rect x="480" y="396" width="7" height="8"/><rect x="462" y="420" width="7" height="8"/>
    <rect x="536" y="346" width="7" height="9"/><rect x="558" y="346" width="7" height="9"/><rect x="536" y="372" width="7" height="9"/><rect x="558" y="398" width="7" height="9"/>
  </g>
  <g stroke="#2A1730" stroke-linecap="round" fill="none">
    <path d="M104 0 V470" stroke-width="7"/>
    <path d="M56 92 H184 M56 116 H164 M86 92 V116" stroke-width="4"/>
    <path d="M492 0 V430" stroke-width="6"/>
    <path d="M438 86 H552 M462 112 H540" stroke-width="3.5"/>
    <path d="M0 128 C170 170 380 178 600 134" stroke-width="2" opacity=".8"/>
    <path d="M0 150 C210 196 420 190 600 162" stroke-width="1.4" opacity=".55"/>
    <path d="M104 150 C220 146 360 136 492 112" stroke-width="1.6" opacity=".6"/>
  </g>
  <rect x="0" y="500" width="600" height="100" fill="#2A1730"/>
  ${T(38, 92, 'Tokyo Afterglow', { size: 66, family: SERIF, fill: '#FBE3B8', weight: 700, spacing: 0.5 })}
  ${T(44, 130, '星野遥 · HOSHINO HARUKA', { size: 15, family: SANS, fill: '#3A2140', weight: 700, spacing: 2.6 })}
  ${T(554, 552, '月が溶ける夜', { size: 30, family: SERIF, fill: '#FBE3B8', anchor: 'end', spacing: 4 })}
  ${T(44, 552, '08 / TOKYO AFTERGLOW', { size: 11, family: SANS, fill: '#F2956E', weight: 700, spacing: 3.4 })}
  `,
  '#F2956E',
  43,
  0.33,
);

// 09 Porch Light · June & The Tides
covers['cover-porch.svg'] = svg(
  `
  <rect x="0" y="306" width="600" height="2" fill="#F3E7CF" opacity=".35"/>
  <path d="M0 306 C90 292 152 316 230 304 S392 288 480 302 S560 314 600 304 L600 600 L0 600 Z" fill="#24344A" opacity=".72"/>
  <circle cx="128" cy="144" r="46" fill="#F3E7CF" opacity=".92"/>
  <circle cx="146" cy="136" r="46" fill="#2E4057"/>
  ${dots([[236, 112, 2, 0.7], [320, 86, 2.4, 0.8], [404, 144, 1.8, 0.6], [498, 92, 2.2, 0.75], [546, 200, 1.6, 0.55], [74, 248, 1.8, 0.55], [284, 214, 1.6, 0.5], [448, 236, 2, 0.6]], '#F3E7CF')}
  <rect x="330" y="286" width="226" height="206" fill="#F3E7CF"/>
  <polygon points="310,286 443,210 576,286" fill="#3E536C"/>
  <polygon points="310,286 443,210 576,286" fill="none" stroke="#F3E7CF" stroke-width="5" opacity=".45"/>
  <rect x="360" y="336" width="66" height="70" rx="4" fill="#F3B65F"/>
  <line x1="393" y1="336" x2="393" y2="406" stroke="#3E536C" stroke-width="5"/>
  <line x1="360" y1="371" x2="426" y2="371" stroke="#3E536C" stroke-width="5"/>
  <path d="M360 336 H426 V366 C408 380 382 380 366 370 C362 364 360 356 360 350 Z" fill="#F3E7CF" opacity=".25"/>
  <rect x="468" y="346" width="62" height="146" rx="3" fill="#D9924A"/>
  <circle cx="516" cy="424" r="4" fill="#5B3B1E"/>
  <circle cx="482" cy="426" r="5" fill="#F3B65F"/>
  <g stroke="#F3B65F" fill="none" stroke-width="1.6" opacity=".85">
    <path d="M300 286 C340 310 400 316 456 306 S540 300 590 316"/>
  </g>
  <g fill="#F3B65F">
    <circle cx="330" cy="300" r="5"/><circle cx="366" cy="308" r="5"/><circle cx="404" cy="311" r="5"/><circle cx="442" cy="308" r="5"/><circle cx="482" cy="302" r="5"/><circle cx="522" cy="304" r="5"/><circle cx="560" cy="311" r="5"/>
  </g>
  <g fill="#1E2C3F">
    <rect x="228" y="406" width="74" height="10" rx="4"/>
    <rect x="236" y="416" width="8" height="64"/><rect x="286" y="416" width="8" height="64"/>
    <rect x="238" y="358" width="8" height="54"/><rect x="238" y="358" width="52" height="8"/><rect x="282" y="358" width="8" height="54"/>
    <rect x="240" y="386" width="48" height="6" opacity=".8"/>
    <rect x="298" y="396" width="38" height="86" rx="5"/>
    <circle cx="286" cy="380" r="12"/>
  </g>
  <rect x="0" y="480" width="600" height="120" fill="#1B283B"/>
  ${T(46, 100, 'JUNE & THE TIDES', { size: 12, family: SANS, fill: '#F3B65F', weight: 700, spacing: 4.6 })}
  ${T(40, 202, 'Porch', { size: 90, family: SERIF, fill: '#F3E7CF', weight: 700 })}
  ${T(40, 286, 'Light', { size: 90, family: SERIF, fill: '#F3E7CF', weight: 700 })}
  ${T(48, 536, '09 / STAY A LITTLE LONGER', { size: 12, family: SANS, fill: '#F3E7CF', weight: 600, spacing: 3.4, opacity: 0.72 })}
  `,
  '#2E4057',
  47,
  0.36,
);

// 10 Paper Planes · Milo Grey
covers['cover-paperplanes.svg'] = svg(
  `
  <g opacity=".55">
    <circle cx="488" cy="118" r="70" fill="none" stroke="#2E4B9B" stroke-width="1.5" stroke-dasharray="3 7"/>
    <circle cx="488" cy="118" r="52" fill="none" stroke="#2E4B9B" stroke-width="1.2"/>
    <circle cx="488" cy="118" r="34" fill="none" stroke="#2E4B9B" stroke-width="1.2"/>
  </g>
  <path d="M62 150 C148 64 252 80 292 154 C332 228 430 248 506 186" fill="none" stroke="#E0633D" stroke-width="3" stroke-dasharray="2 12" stroke-linecap="round"/>
  <path d="M78 430 C150 352 228 380 304 362 C378 344 462 308 530 258" fill="none" stroke="#2E4B9B" stroke-width="2" stroke-dasharray="4 9" stroke-linecap="round" opacity=".65"/>
  <g transform="translate(326 236) rotate(-18)">
    <polygon points="0,62 138,0 66,94" fill="#2E4B9B"/>
    <polygon points="0,62 66,94 52,128" fill="#1E3575"/>
    <polygon points="66,94 138,0 66,70" fill="#F7F0E2"/>
    <polygon points="66,94 138,0 96,86" fill="#A9C4E8"/>
    <polygon points="0,62 66,94 66,70" fill="#4568B8"/>
    <path d="M66 94 L52 128" stroke="#1E3575" stroke-width="2"/>
  </g>
  <g transform="translate(96 388) rotate(-12)">
    <polygon points="0,34 74,0 36,52" fill="#E0633D"/>
    <polygon points="36,52 74,0 36,38" fill="#F7F0E2"/>
    <polygon points="0,34 36,52 28,70" fill="#B84A2C"/>
    <polygon points="0,34 36,52 36,38" fill="#F08A5F"/>
  </g>
  <path d="M368 470 q24 -18 48 0 q22 -16 44 0 q18 -12 34 0" fill="none" stroke="#2E4B9B" stroke-width="2" opacity=".35" stroke-linecap="round"/>
  <rect x="44" y="40" width="128" height="38" rx="19" fill="none" stroke="#E0633D" stroke-width="2" transform="rotate(-9 108 59)"/>
  ${T(110, 65, 'AIR MAIL', { size: 13, family: SANS, fill: '#E0633D', weight: 700, spacing: 3.4, anchor: 'middle', transform: 'rotate(-9 110 65)' })}
  ${T(44, 512, 'Paper Planes', { size: 76, family: SERIF, fill: '#22336B', weight: 700 })}
  ${T(48, 550, 'MILO GREY · 2023', { size: 14, family: SANS, fill: '#3B4E86', weight: 700, spacing: 3.6 })}
  ${T(554, 64, '10', { size: 13, family: SANS, fill: '#22336B', weight: 700, anchor: 'end' })}
  `,
  '#EDE4D0',
  53,
  0.4,
);

// 11 落日收藏家 · 苏晚晴
covers['cover-luori.svg'] = svg(
  `
  <circle cx="494" cy="128" r="86" fill="#F6D3B1"/>
  <circle cx="494" cy="128" r="112" fill="none" stroke="#F6EAD6" stroke-width="1.2" opacity=".4" stroke-dasharray="2 9"/>
  <line x1="48" y1="408" x2="552" y2="408" stroke="#F6EAD6" stroke-width="5" stroke-linecap="round"/>
  <line x1="48" y1="530" x2="552" y2="530" stroke="#F6EAD6" stroke-width="5" stroke-linecap="round"/>
  <g>
    <rect x="76" y="292" width="86" height="116" rx="12" fill="#F6EAD6" opacity=".92"/>
    <rect x="76" y="292" width="86" height="22" rx="8" fill="#8E3B24"/>
    <circle cx="119" cy="362" r="30" fill="#F2B45E"/>
    <circle cx="119" cy="362" r="38" fill="none" stroke="#D45F3C" stroke-width="2" opacity=".6"/>
  </g>
  <g>
    <rect x="196" y="322" width="72" height="86" rx="10" fill="#F6EAD6" opacity=".8"/>
    <rect x="196" y="322" width="72" height="18" rx="7" fill="#8E3B24"/>
    <circle cx="232" cy="370" r="22" fill="#EE8A5B"/>
  </g>
  <g>
    <rect x="330" y="274" width="96" height="134" rx="14" fill="#F6EAD6" opacity=".95"/>
    <rect x="330" y="274" width="96" height="24" rx="9" fill="#7C301E"/>
    <circle cx="378" cy="352" r="36" fill="#F2C84B"/>
    <circle cx="378" cy="352" r="46" fill="none" stroke="#D45F3C" stroke-width="2" opacity=".55"/>
  </g>
  <g>
    <rect x="456" y="316" width="64" height="92" rx="10" fill="#F6EAD6" opacity=".75"/>
    <rect x="456" y="316" width="64" height="18" rx="7" fill="#8E3B24"/>
    <circle cx="488" cy="368" r="20" fill="#F08A66"/>
  </g>
  <g>
    <rect x="108" y="436" width="58" height="94" rx="10" fill="#F6EAD6" opacity=".7"/>
    <rect x="108" y="436" width="58" height="16" rx="6" fill="#8E3B24"/>
    <circle cx="137" cy="490" r="17" fill="#F2B45E"/>
  </g>
  <g>
    <rect x="338" y="446" width="74" height="84" rx="11" fill="#F6EAD6" opacity=".82"/>
    <rect x="338" y="446" width="74" height="17" rx="6" fill="#8E3B24"/>
    <circle cx="375" cy="492" r="23" fill="#F2C84B"/>
  </g>
  <g>
    <rect x="452" y="460" width="56" height="70" rx="9" fill="#F6EAD6" opacity=".66"/>
    <rect x="452" y="460" width="56" height="15" rx="6" fill="#8E3B24"/>
    <circle cx="480" cy="500" r="15" fill="#EE8A5B"/>
  </g>
  ${T(46, 82, 'SU WANQING · 2026', { size: 12, family: SANS, fill: '#F6EAD6', weight: 700, spacing: 4.2, opacity: 0.86 })}
  ${T(38, 174, '落日收藏家', { size: 72, fill: '#F6EAD6', spacing: 2 })}
  ${T(42, 212, 'THE SUNSET COLLECTOR', { size: 12, family: SANS, fill: '#3A1F14', weight: 700, spacing: 4.4 })}
  ${T(48, 580, '11', { size: 13, family: SANS, fill: '#F6EAD6', anchor: 'start', opacity: 0.75 })}
  `,
  '#D45F3C',
  59,
  0.35,
);

// Playlist: 每日精选
covers['pl-daily.svg'] = svg(
  `
  <circle cx="300" cy="282" r="148" fill="#E7774F"/>
  <rect x="0" y="282" width="600" height="318" fill="#164A42"/>
  <g stroke="#F2E7D5" stroke-width="2" opacity=".45" fill="none">
    <path d="M300 90 V58 M300 474 V506 M108 282 H76 M492 282 H524 M164 146 L142 124 M436 418 L458 440 M436 146 L458 124 M164 418 L142 440"/>
  </g>
  <circle cx="300" cy="282" r="148" fill="none" stroke="#164A42" stroke-width="4"/>
  <path d="M0 282 H600" stroke="#F2E7D5" stroke-width="2" opacity=".5"/>
  <path d="M0 312 H600 M0 344 H600" stroke="#F2E7D5" stroke-width="1" opacity=".2"/>
  <g transform="translate(468 86)">
    <circle cx="0" cy="0" r="50" fill="#F2E7D5"/>
    <circle cx="0" cy="0" r="42" fill="none" stroke="#164A42" stroke-width="1.4" stroke-dasharray="2 5"/>
    ${T(0, 2, 'FM', { size: 24, family: SANS, fill: '#164A42', weight: 800, anchor: 'middle', spacing: 1.5 })}
    ${T(0, 22, 'DAILY', { size: 9, family: SANS, fill: '#164A42', weight: 700, anchor: 'middle', spacing: 2.4 })}
  </g>
  ${T(48, 80, 'EVERY DAY, A NEW SOUND', { size: 12, family: SANS, fill: '#164A42', weight: 700, spacing: 3.8 })}
  ${T(44, 476, '每日精选', { size: 88, fill: '#F2E7D5', spacing: 5 })}
  ${T(48, 520, 'DAILY SELECTION · 晚风与灯火', { size: 16, family: SANS, fill: '#F2E7D5', weight: 600, spacing: 2.6, opacity: 0.88 })}
  <line x1="48" y1="544" x2="552" y2="544" stroke="#F2E7D5" stroke-width="1" opacity=".35"/>
  ${T(48, 572, 'DEC 31 · 10 TRACKS', { size: 11, family: SANS, fill: '#E7774F', weight: 700, spacing: 3.2 })}
  ${T(552, 572, '更新于 00:00', { size: 12, family: SANS, fill: '#F2E7D5', weight: 500, anchor: 'end', opacity: 0.75 })}
  `,
  '#F2E7D5',
  61,
  0.38,
);

// Playlist: 深夜独处
covers['pl-night.svg'] = svg(
  `
  <circle cx="472" cy="128" r="76" fill="#F4E8C9"/>
  <circle cx="506" cy="104" r="76" fill="#151A35"/>
  <circle cx="472" cy="128" r="94" fill="none" stroke="#F4E8C9" stroke-width="1" opacity=".22" stroke-dasharray="2 10"/>
  ${dots([[88, 108, 2.4, 0.8], [162, 82, 1.8, 0.6], [244, 142, 2.6, 0.85], [318, 86, 1.6, 0.5], [522, 112, 2, 0.7], [176, 238, 1.8, 0.55], [538, 274, 2.2, 0.65], [82, 294, 1.6, 0.5], [466, 326, 1.8, 0.55]], '#F4E8C9')}
  <path d="M0 396 C90 372 150 420 240 394 S386 362 470 394 S558 418 600 396 L600 600 L0 600 Z" fill="#202B55"/>
  <path d="M0 450 C92 426 158 474 250 448 S402 420 488 450 S564 470 600 452 L600 600 L0 600 Z" fill="#1A2348"/>
  <path d="M0 396 C90 372 150 420 240 394 S386 362 470 394 S558 418 600 396" fill="none" stroke="#F4E8C9" stroke-width="1.6" opacity=".35"/>
  <g fill="none" stroke="#F4E8C9" stroke-width="1.2" opacity=".28">
    <path d="M92 470 C140 452 190 486 238 470"/>
    <path d="M330 506 C386 486 438 518 492 502"/>
    <path d="M420 550 C458 536 500 560 546 548"/>
  </g>
  <line x1="48" y1="92" x2="200" y2="92" stroke="#E9B97A" stroke-width="2"/>
  ${T(48, 128, 'AFTER HOURS', { size: 12, family: SANS, fill: '#E9B97A', weight: 700, spacing: 4.8 })}
  ${T(42, 246, '深夜独处', { size: 88, fill: '#F4E8C9', spacing: 5 })}
  ${T(48, 290, '把世界调成静音，把耳机留给自己。', { size: 15, family: SANS, fill: '#F4E8C9', weight: 500, opacity: 0.82 })}
  ${T(48, 558, 'VOL. 08 · 深夜电台', { size: 12, family: SANS, fill: '#F4E8C9', weight: 600, spacing: 3, opacity: 0.65 })}
  ${T(552, 558, 'play after 23:00', { size: 12, family: SANS, fill: '#E9B97A', weight: 600, anchor: 'end', opacity: 0.85 })}
  `,
  '#151A35',
  67,
  0.34,
);

// Playlist: 通勤路上
covers['pl-commute.svg'] = svg(
  `
  <circle cx="488" cy="112" r="98" fill="#F2C84B"/>
  <g stroke="#F5EFE3" fill="none" stroke-linecap="round" stroke-linejoin="round">
    <path d="M62 286 H288 L348 226 H538" stroke-width="9"/>
    <path d="M62 374 H168 L228 434 H462 L522 374 H566" stroke-width="9" opacity=".7"/>
    <path d="M348 226 V148 H432" stroke-width="9"/>
  </g>
  <g fill="#F5EFE3">
    <circle cx="62" cy="286" r="13"/><circle cx="348" cy="226" r="13"/><circle cx="538" cy="226" r="13"/><circle cx="168" cy="374" r="13"/><circle cx="462" cy="434" r="13"/><circle cx="566" cy="374" r="13"/>
  </g>
  <g fill="#F2C84B">
    <circle cx="288" cy="286" r="13"/><circle cx="228" cy="434" r="13"/><circle cx="348" cy="148" r="13"/><circle cx="432" cy="148" r="13"/>
  </g>
  <g transform="translate(446 384)">
    <rect x="-54" y="-44" width="108" height="86" rx="18" fill="#1E356F"/>
    <rect x="-40" y="-28" width="80" height="36" rx="8" fill="#F2C84B"/>
    <rect x="-40" y="-28" width="38" height="36" rx="8" fill="#9BC1E8" opacity=".9"/>
    <circle cx="-28" cy="28" r="10" fill="#F5EFE3"/><circle cx="28" cy="28" r="10" fill="#F5EFE3"/>
    <rect x="-30" y="-62" width="60" height="14" rx="7" fill="#1E356F"/>
  </g>
  ${T(48, 78, '08:15 AM · ON THE WAY', { size: 12, family: SANS, fill: '#F5EFE3', weight: 700, spacing: 3.8, opacity: 0.85 })}
  ${T(40, 178, '通勤路上', { size: 80, fill: '#F5EFE3', spacing: 3 })}
  ${T(48, 218, '给清晨一点节拍', { size: 18, family: SANS, fill: '#F2C84B', weight: 600, spacing: 2.4 })}
  <line x1="48" y1="512" x2="552" y2="512" stroke="#F5EFE3" stroke-width="1" opacity=".35"/>
  ${T(48, 548, 'COMMUTE MIX · 8 TRACKS', { size: 12, family: SANS, fill: '#F5EFE3', weight: 600, spacing: 3, opacity: 0.75 })}
  ${T(552, 548, '下一站：好心情', { size: 13, family: SANS, fill: '#F2C84B', weight: 500, anchor: 'end' })}
  `,
  '#2D4C9A',
  71,
  0.36,
);

// Playlist: 雨天窗边
covers['pl-rain.svg'] = svg(
  `
  <g opacity=".7">
    <circle cx="108" cy="426" r="58" fill="#E9B45F" opacity=".55" filter="url(#soft)"/>
    <circle cx="242" cy="386" r="44" fill="#E7775A" opacity=".55" filter="url(#soft)"/>
    <circle cx="430" cy="410" r="66" fill="#F2D28B" opacity=".5" filter="url(#soft)"/>
    <circle cx="534" cy="356" r="38" fill="#9BC1D8" opacity=".55" filter="url(#soft)"/>
  </g>
  <g fill="none" stroke="#D7E2EA" stroke-width="5" opacity=".65">
    <rect x="34" y="34" width="532" height="532" rx="10"/>
    <line x1="300" y1="34" x2="300" y2="566"/>
    <line x1="34" y1="300" x2="566" y2="300"/>
  </g>
  <g fill="#E6EEF3" opacity=".62">
    <path d="M132 92 C140 112 154 126 154 142 A22 22 0 0 1 110 142 C110 126 124 112 132 92 Z"/>
    <path d="M468 122 C474 138 486 150 486 162 A18 18 0 0 1 450 162 C450 150 462 138 468 122 Z" opacity=".7"/>
    <path d="M366 344 C374 362 388 376 388 392 A22 22 0 0 1 344 392 C344 376 358 362 366 344 Z" opacity=".55"/>
    <path d="M182 344 C188 358 198 368 198 380 A16 16 0 0 1 166 380 C166 368 176 358 182 344 Z" opacity=".5"/>
  </g>
  <g stroke="#E6EEF3" stroke-width="2" stroke-linecap="round" opacity=".42">
    <line x1="92" y1="188" x2="82" y2="222"/><line x1="154" y1="210" x2="146" y2="238"/><line x1="230" y1="86" x2="222" y2="116"/><line x1="252" y1="188" x2="246" y2="212"/>
    <line x1="398" y1="88" x2="392" y2="114"/><line x1="530" y1="196" x2="522" y2="228"/><line x1="514" y1="258" x2="508" y2="284"/><line x1="76" y1="484" x2="70" y2="510"/><line x1="262" y1="478" x2="256" y2="506"/><line x1="462" y1="476" x2="456" y2="504"/>
  </g>
  <rect x="0" y="440" width="600" height="160" fill="#3A4A5C" opacity=".62"/>
  ${T(48, 80, 'RAINY WINDOW · VOL. 06', { size: 12, family: SANS, fill: '#E6EEF3', weight: 700, spacing: 3.8, opacity: 0.85 })}
  ${T(42, 516, '雨天窗边', { size: 84, fill: '#F2EFE7', spacing: 5 })}
  ${T(48, 556, '适合发呆的十首歌 · 配一杯热茶', { size: 15, family: SANS, fill: '#D7E2EA', weight: 500, spacing: 1.8, opacity: 0.88 })}
  <g transform="translate(514 482)">
    <circle cx="0" cy="0" r="42" fill="none" stroke="#F2EFE7" stroke-width="1.4" opacity=".5"/>
    ${T(0, 6, '雨', { size: 30, family: SERIF, fill: '#F2EFE7', anchor: 'middle', opacity: 0.85 })}
  </g>
  `,
  '#52667A',
  73,
  0.38,
);

// Playlist: 专注时刻
covers['pl-focus.svg'] = svg(
  `
  <g fill="none" stroke="#2F5D50">
    <circle cx="418" cy="212" r="168" stroke-width="1.4" opacity=".26"/>
    <circle cx="418" cy="212" r="128" stroke-width="1.6" opacity=".4"/>
    <circle cx="418" cy="212" r="88" stroke-width="2" opacity=".62"/>
    <circle cx="418" cy="212" r="48" stroke-width="2.4" opacity=".8"/>
  </g>
  <circle cx="418" cy="212" r="20" fill="#D9774E"/>
  <g fill="none" stroke="#2F5D50" stroke-width="1" opacity=".35">
    <path d="M48 212 H250 M48 242 H206 M48 272 H168"/>
    <path d="M418 44 V140 M448 44 V110 M478 44 V80"/>
  </g>
  <rect x="48" y="366" width="504" height="1.5" fill="#2F5D50" opacity=".38"/>
  <g transform="translate(48 398)">
    <rect x="0" y="0" width="112" height="34" rx="17" fill="#2F5D50"/>
    ${T(56, 23, '45 MIN', { size: 12, family: SANS, fill: '#E9E5D8', weight: 700, spacing: 2.4, anchor: 'middle' })}
    <rect x="122" y="0" width="112" height="34" rx="17" fill="none" stroke="#2F5D50" stroke-width="1.4"/>
    ${T(178, 23, 'DEEP WORK', { size: 12, family: SANS, fill: '#2F5D50', weight: 700, spacing: 2.4, anchor: 'middle' })}
    <rect x="244" y="0" width="112" height="34" rx="17" fill="none" stroke="#2F5D50" stroke-width="1.4"/>
    ${T(300, 23, 'NO LYRICS', { size: 12, family: SANS, fill: '#2F5D50', weight: 700, spacing: 2.4, anchor: 'middle' })}
  </g>
  ${T(46, 84, 'DEEP FOCUS · 专注时刻', { size: 12, family: SANS, fill: '#2F5D50', weight: 700, spacing: 3.8 })}
  ${T(42, 176, '专注时刻', { size: 82, fill: '#1E3C33', spacing: 4 })}
  ${T(48, 208, '把音量调到刚好，让思绪慢慢沉下来。', { size: 14, family: SANS, fill: '#3E5B51', weight: 500 })}
  ${T(48, 558, 'AMBIENT / ELECTRONIC / INSTRUMENTAL', { size: 11, family: SANS, fill: '#2F5D50', weight: 600, spacing: 2.8, opacity: 0.8 })}
  `,
  '#E9E5D8',
  79,
  0.38,
);

// Playlist: 民谣拾光
covers['pl-folk.svg'] = svg(
  `
  <path d="M0 470 C100 438 190 482 300 458 S480 430 600 462 L600 600 L0 600 Z" fill="#8C8A5A"/>
  <path d="M0 522 C120 496 220 536 330 514 S518 496 600 518 L600 600 L0 600 Z" fill="#5F6445"/>
  <circle cx="448" cy="164" r="82" fill="#F6EAD0" opacity=".85"/>
  <g transform="translate(356 286) rotate(24)">
    <rect x="-30" y="-178" width="60" height="150" rx="8" fill="#7C4326"/>
    <rect x="-36" y="-196" width="72" height="26" rx="8" fill="#5B2F1A"/>
    <rect x="-8" y="-220" width="16" height="28" rx="4" fill="#5B2F1A"/>
    <circle cx="0" cy="8" r="92" fill="#B65B3A"/>
    <circle cx="0" cy="8" r="64" fill="#C96A44"/>
    <circle cx="0" cy="8" r="30" fill="#3C2416"/>
    <circle cx="0" cy="8" r="36" fill="none" stroke="#F2D9A6" stroke-width="2" opacity=".55"/>
    <rect x="-46" y="82" width="92" height="20" rx="5" fill="#7C2F1E"/>
    <g stroke="#F2D9A6" stroke-width="1.6" opacity=".85">
      <line x1="-12" y1="-178" x2="-12" y2="90"/><line x1="-4" y1="-178" x2="-4" y2="90"/><line x1="4" y1="-178" x2="4" y2="90"/><line x1="12" y1="-178" x2="12" y2="90"/>
    </g>
    <line x1="0" y1="-212" x2="0" y2="-178" stroke="#F2D9A6" stroke-width="1.4" opacity=".7"/>
    <circle cx="0" cy="-168" r="6" fill="#3C2416"/><circle cx="0" cy="-150" r="6" fill="#3C2416"/><circle cx="0" cy="-132" r="6" fill="#3C2416"/>
  </g>
  ${T(48, 84, 'FOLK MEMORIES · 拾光', { size: 12, family: SANS, fill: '#3B2A17', weight: 700, spacing: 3.8, opacity: 0.8 })}
  ${T(42, 184, '民谣拾光', { size: 86, fill: '#2F2416', spacing: 5 })}
  ${T(48, 224, '把故事唱给晚风，把四季写进和弦。', { size: 15, family: SANS, fill: '#4A3620', weight: 500 })}
  <line x1="48" y1="252" x2="290" y2="252" stroke="#2F2416" stroke-width="1.4" opacity=".5"/>
  ${T(48, 560, 'GUITAR · STORIES · FOUR SEASONS', { size: 11, family: SANS, fill: '#F2E3C6', weight: 600, spacing: 3 })}
  ${T(552, 560, '08 TRACKS', { size: 11, family: SANS, fill: '#F2E3C6', weight: 600, anchor: 'end', spacing: 2.4, opacity: 0.85 })}
  `,
  '#E4C98F',
  83,
  0.4,
);

// Playlist: 周末慢拍
covers['pl-weekend.svg'] = svg(
  `
  <rect x="0" y="0" width="600" height="600" fill="#F2C7AE"/>
  <g opacity=".55">
    <rect x="0" y="438" width="600" height="110" fill="#E8B396"/>
    <g fill="#F2C7AE">
      <circle cx="34" cy="466" r="14"/><circle cx="86" cy="466" r="14"/><circle cx="138" cy="466" r="14"/><circle cx="190" cy="466" r="14"/><circle cx="242" cy="466" r="14"/><circle cx="294" cy="466" r="14"/><circle cx="346" cy="466" r="14"/><circle cx="398" cy="466" r="14"/><circle cx="450" cy="466" r="14"/><circle cx="502" cy="466" r="14"/><circle cx="554" cy="466" r="14"/>
      <circle cx="60" cy="518" r="14"/><circle cx="112" cy="518" r="14"/><circle cx="164" cy="518" r="14"/><circle cx="216" cy="518" r="14"/><circle cx="268" cy="518" r="14"/><circle cx="320" cy="518" r="14"/><circle cx="372" cy="518" r="14"/><circle cx="424" cy="518" r="14"/><circle cx="476" cy="518" r="14"/><circle cx="528" cy="518" r="14"/><circle cx="580" cy="518" r="14"/>
    </g>
  </g>
  <g transform="translate(488 166)">
    <circle cx="0" cy="0" r="108" fill="#262322"/>
    <circle cx="0" cy="0" r="84" fill="none" stroke="#3B3735" stroke-width="1.4"/>
    <circle cx="0" cy="0" r="62" fill="none" stroke="#3B3735" stroke-width="1.2"/>
    <circle cx="0" cy="0" r="40" fill="#E7774F"/>
    <circle cx="0" cy="0" r="8" fill="#262322"/>
    <circle cx="0" cy="0" r="40" fill="none" stroke="#F2C7AE" stroke-width="1.2" opacity=".5"/>
    <path d="M-28 -34 A44 44 0 0 1 18 -46" fill="none" stroke="#F6E2D2" stroke-width="2.4" stroke-linecap="round" opacity=".45"/>
    ${T(0, -14, 'SLOW', { size: 9, family: SANS, fill: '#262322', weight: 800, anchor: 'middle', spacing: 1.8 })}
    ${T(0, 27, 'WEEKEND', { size: 7.5, family: SANS, fill: '#262322', weight: 800, anchor: 'middle', spacing: 1.2 })}
  </g>
  <g transform="translate(150 336)">
    <rect x="-66" y="-32" width="132" height="92" rx="18" fill="#F6EAD9"/>
    <path d="M66 0 C106 0 106 50 66 50" fill="none" stroke="#F6EAD9" stroke-width="16"/>
    <ellipse cx="0" cy="-32" rx="66" ry="14" fill="#5B3727"/>
    <ellipse cx="0" cy="-32" rx="52" ry="9" fill="#3A2117"/>
    <path d="M-22 -66 C-36 -86 -8 -92 -22 -114 M8 -62 C-6 -82 22 -88 8 -110" fill="none" stroke="#F6EAD9" stroke-width="5" stroke-linecap="round" opacity=".72"/>
  </g>
  ${T(46, 82, 'SLOW WEEKEND · 咖啡与唱片', { size: 12, family: SANS, fill: '#3A2419', weight: 700, spacing: 3.4, opacity: 0.8 })}
  ${T(40, 176, '周末慢拍', { size: 74, fill: '#2E1D14', spacing: 3 })}
  ${T(46, 216, '阳光、咖啡，和一张慢慢转的唱片。', { size: 14, family: SANS, fill: '#4B3021', weight: 500, spacing: 0.4 })}
  ${T(48, 572, 'SATURDAY · 15:30 · SIDE A', { size: 11, family: SANS, fill: '#2E1D14', weight: 700, spacing: 3 })}
  `,
  '#F2C7AE',
  89,
  0.38,
);

let count = 0;
for (const [name, content] of Object.entries(covers)) {
  writeFileSync(join(OUT, name), content, 'utf8');
  count += 1;
}
console.log(`Generated ${count} covers in ${OUT}`);

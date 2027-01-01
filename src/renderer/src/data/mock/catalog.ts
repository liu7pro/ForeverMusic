import type { Album, Artist, Banner, Playlist, Song } from '../types';
import { publicAsset } from '@/lib/publicAsset';

const cover = (file: string): string => publicAsset(`covers/${file}`);

export const GENRES = ['民谣', '流行', '独立', '电子', 'R&B', '日系', '英文'] as const;

export const HOT_SEARCHES = [
  '晚风经过你',
  '月が溶ける夜',
  '林屿',
  '深夜',
  '民谣',
  'Neon Rain',
  '苏晚晴',
  '雨天',
];

interface ArtistSeed {
  id: string;
  name: string;
  alias?: string;
  description: string;
  tags: string[];
}

const ARTIST_SEEDS: ArtistSeed[] = [
  {
    id: 'a-linyu',
    name: '林屿',
    alias: 'Linyu',
    description: '把日常写成歌的民谣唱作人，声音里有旧街与晚风。',
    tags: ['民谣', '华语', '唱作人'],
  },
  {
    id: 'a-suwanqing',
    name: '苏晚晴',
    alias: 'Su Wanqing',
    description: '擅长用清亮声线描绘城市夜景的流行女歌手。',
    tags: ['流行', '华语', '女声'],
  },
  {
    id: 'a-chenmo',
    name: '陈默',
    alias: 'Chen Mo',
    description: '低音吉他手出身的唱作人，歌里总有一场没下完的雨。',
    tags: ['民谣', '华语', '叙事'],
  },
  {
    id: 'a-xiazhihui',
    name: '夏之绘',
    alias: 'Natsue',
    description: '汽水味的城市流行组合，记录夏天与午后的慢节拍。',
    tags: ['城市流行', '流行', '华语'],
  },
  {
    id: 'a-qinghe',
    name: '青禾乐队',
    alias: 'Qinghe Band',
    description: '四人独立乐队，用吉他噪音与合唱记录年轻人的倔强。',
    tags: ['独立', '乐队', '华语'],
  },
  {
    id: 'a-nanzhi',
    name: '南栀',
    alias: 'Nanzhi',
    description: '午夜系 R&B 歌手，声线像一杯加冰的深烘美式。',
    tags: ['R&B', '华语', '夜晚'],
  },
  {
    id: 'a-bailu',
    name: '白鹿电台',
    alias: 'White Deer Radio',
    description: '电子氛围计划，在透明频率里采集城市与雨声。',
    tags: ['电子', '氛围', '纯音乐'],
  },
  {
    id: 'a-xingye',
    name: '星野遥',
    alias: 'Hoshino Haruka',
    description: '来自东京的城市流行创作歌手，旋律像融化的月亮。',
    tags: ['日系', '城市流行', '日本'],
  },
  {
    id: 'a-june',
    name: 'June & The Tides',
    alias: 'June & The Tides',
    description: '来自波特兰的独立双人组，擅长把平凡夜晚写成电影。',
    tags: ['英文', '独立', '美国'],
  },
  {
    id: 'a-milo',
    name: 'Milo Grey',
    alias: 'Milo Grey',
    description: '英伦民谣歌手，用一台旧收音机收藏秋天。',
    tags: ['英文', '民谣', '英国'],
  },
];

export const CATALOG_ARTISTS: Artist[] = ARTIST_SEEDS;

const artistMap = new Map(CATALOG_ARTISTS.map((artist) => [artist.id, artist]));

interface AlbumSeed {
  id: string;
  name: string;
  coverFile: string;
  artistId: string;
  year: number;
}

const ALBUM_SEEDS: AlbumSeed[] = [
  { id: 'al-guitusheng', name: '归途有声', coverFile: 'cover-guitusheng.svg', artistId: 'a-linyu', year: 2025 },
  { id: 'al-yehang', name: '夜航星图', coverFile: 'cover-yehang.svg', artistId: 'a-suwanqing', year: 2025 },
  { id: 'al-jiuxiang', name: '旧巷口', coverFile: 'cover-jiuxiang.svg', artistId: 'a-chenmo', year: 2024 },
  { id: 'al-wuhou', name: '午后三点半', coverFile: 'cover-wuhou.svg', artistId: 'a-xiazhihui', year: 2025 },
  { id: 'al-chaoxi', name: '潮汐与回响', coverFile: 'cover-chaoxi.svg', artistId: 'a-qinghe', year: 2025 },
  { id: 'al-yeban', name: '夜班手记', coverFile: 'cover-yeban.svg', artistId: 'a-nanzhi', year: 2024 },
  { id: 'al-touming', name: '透明频率', coverFile: 'cover-touming.svg', artistId: 'a-bailu', year: 2025 },
  { id: 'al-tokyo', name: 'Tokyo Afterglow', coverFile: 'cover-tokyo.svg', artistId: 'a-xingye', year: 2025 },
  { id: 'al-porch', name: 'Porch Light', coverFile: 'cover-porch.svg', artistId: 'a-june', year: 2024 },
  { id: 'al-paperplanes', name: 'Paper Planes', coverFile: 'cover-paperplanes.svg', artistId: 'a-milo', year: 2023 },
  { id: 'al-luori', name: '落日收藏家', coverFile: 'cover-luori.svg', artistId: 'a-suwanqing', year: 2026 },
];

export const CATALOG_ALBUMS: Album[] = ALBUM_SEEDS.map((album) => ({
  id: album.id,
  name: album.name,
  cover: cover(album.coverFile),
  artistId: album.artistId,
  year: album.year,
}));

const albumMap = new Map(CATALOG_ALBUMS.map((album) => [album.id, album]));

interface SongSeed {
  id: string;
  name: string;
  artistIds: string[];
  albumId: string;
  durationSec: number;
  tags: string[];
  popularity: number;
}

const SONG_SEEDS: SongSeed[] = [
  { id: 's-001', name: '晚风经过你', artistIds: ['a-linyu'], albumId: 'al-guitusheng', durationSec: 156, tags: ['民谣', '华语', '温柔'], popularity: 98 },
  { id: 's-002', name: '夜航星图', artistIds: ['a-suwanqing'], albumId: 'al-yehang', durationSec: 162, tags: ['流行', '华语', '夜晚'], popularity: 96 },
  { id: 's-003', name: '雨停之前', artistIds: ['a-chenmo'], albumId: 'al-jiuxiang', durationSec: 144, tags: ['民谣', '华语'], popularity: 88 },
  { id: 's-004', name: '夏日慢车', artistIds: ['a-xiazhihui'], albumId: 'al-wuhou', durationSec: 150, tags: ['流行', '城市流行', '华语'], popularity: 92 },
  { id: 's-005', name: '潮汐来信', artistIds: ['a-qinghe'], albumId: 'al-chaoxi', durationSec: 168, tags: ['独立', '乐队', '华语'], popularity: 90 },
  { id: 's-006', name: '凌晨四点的便利店', artistIds: ['a-nanzhi'], albumId: 'al-yeban', durationSec: 153, tags: ['R&B', '华语', '夜晚'], popularity: 89 },
  { id: 's-007', name: '玻璃海', artistIds: ['a-bailu'], albumId: 'al-touming', durationSec: 138, tags: ['电子', '氛围', '纯音乐'], popularity: 85 },
  { id: 's-008', name: '银河便利店', artistIds: ['a-suwanqing'], albumId: 'al-yehang', durationSec: 147, tags: ['流行', '华语', '浪漫'], popularity: 91 },
  { id: 's-009', name: '山茶与旧信', artistIds: ['a-linyu'], albumId: 'al-guitusheng', durationSec: 159, tags: ['民谣', '华语', '叙事'], popularity: 87 },
  { id: 's-010', name: '橘子汽水', artistIds: ['a-xiazhihui'], albumId: 'al-wuhou', durationSec: 132, tags: ['流行', '华语', '夏日'], popularity: 90 },
  { id: 's-011', name: '未寄出的明信片', artistIds: ['a-chenmo'], albumId: 'al-jiuxiang', durationSec: 148, tags: ['民谣', '华语'], popularity: 84 },
  { id: 's-012', name: '月が溶ける夜', artistIds: ['a-xingye'], albumId: 'al-tokyo', durationSec: 165, tags: ['日系', '城市流行'], popularity: 95 },
  { id: 's-013', name: 'Slow Dancing in the Kitchen', artistIds: ['a-june'], albumId: 'al-porch', durationSec: 140, tags: ['英文', '独立'], popularity: 86 },
  { id: 's-014', name: 'Autumn Radio', artistIds: ['a-milo'], albumId: 'al-paperplanes', durationSec: 144, tags: ['英文', '民谣'], popularity: 83 },
  { id: 's-015', name: '云层之上', artistIds: ['a-qinghe'], albumId: 'al-chaoxi', durationSec: 154, tags: ['独立', '乐队', '华语'], popularity: 82 },
  { id: 's-016', name: '旧城漫步', artistIds: ['a-nanzhi'], albumId: 'al-yeban', durationSec: 146, tags: ['R&B', '华语'], popularity: 81 },
  { id: 's-017', name: '落日收藏家', artistIds: ['a-suwanqing'], albumId: 'al-luori', durationSec: 142, tags: ['流行', '华语'], popularity: 93 },
  { id: 's-018', name: '海风与旧吉他', artistIds: ['a-linyu'], albumId: 'al-guitusheng', durationSec: 151, tags: ['民谣', '华语'], popularity: 86 },
  { id: 's-019', name: '等一场雪', artistIds: ['a-chenmo'], albumId: 'al-jiuxiang', durationSec: 158, tags: ['民谣', '华语'], popularity: 80 },
  { id: 's-020', name: 'Neon Rain', artistIds: ['a-bailu'], albumId: 'al-touming', durationSec: 136, tags: ['电子', '英文'], popularity: 88 },
  { id: 's-021', name: '春日来信', artistIds: ['a-qinghe'], albumId: 'al-chaoxi', durationSec: 139, tags: ['独立', '民谣', '华语'], popularity: 79 },
  { id: 's-022', name: '零点以后', artistIds: ['a-xiazhihui'], albumId: 'al-wuhou', durationSec: 149, tags: ['流行', '城市流行', '华语'], popularity: 85 },
  { id: 's-023', name: '琥珀色黄昏', artistIds: ['a-nanzhi'], albumId: 'al-yeban', durationSec: 157, tags: ['R&B', '华语', '夜晚'], popularity: 84 },
  { id: 's-024', name: '候鸟', artistIds: ['a-suwanqing'], albumId: 'al-luori', durationSec: 161, tags: ['流行', '华语'], popularity: 78 },
  { id: 's-025', name: '雾中信号', artistIds: ['a-bailu'], albumId: 'al-touming', durationSec: 148, tags: ['电子', '华语'], popularity: 76 },
  { id: 's-026', name: '慢慢', artistIds: ['a-linyu'], albumId: 'al-guitusheng', durationSec: 133, tags: ['民谣', '华语', '温柔'], popularity: 89 },
];

function buildSongs(): Song[] {
  return SONG_SEEDS.map((seed) => {
    const album = albumMap.get(seed.albumId);
    if (!album) throw new Error(`Unknown album ${seed.albumId}`);
    const artists = seed.artistIds.map((id) => artistMap.get(id)).filter((a): a is Artist => Boolean(a));
    return {
      id: seed.id,
      name: seed.name,
      artists,
      album,
      duration: seed.durationSec * 1000,
      cover: album.cover,
      tags: seed.tags,
      popularity: seed.popularity,
    };
  });
}

export const CATALOG_SONGS: Song[] = buildSongs();
const songMap = new Map(CATALOG_SONGS.map((song) => [song.id, song]));

interface PlaylistSeed {
  id: string;
  name: string;
  coverFile: string;
  description: string;
  creator: { id: string; name: string };
  tags: string[];
  playCount: number;
  songIds: string[];
  subtitle?: string;
}

const PLAYLIST_SEEDS: PlaylistSeed[] = [
  {
    id: 'pl-daily',
    name: '每日精选 · 晚风与灯火',
    coverFile: 'pl-daily.svg',
    description: '十首歌，陪你从黄昏走到夜色深处。每天更新，只收刚刚好的声音。',
    creator: { id: 'fm-editor', name: 'ForeverMusic 编辑部' },
    tags: ['每日推荐', '夜晚', '混合'],
    playCount: 1_283_000,
    songIds: ['s-001', 's-002', 's-012', 's-004', 's-006', 's-013', 's-009', 's-017', 's-020', 's-026'],
    subtitle: '每天 00:00 更新',
  },
  {
    id: 'pl-night',
    name: '深夜独处 · 把世界调成静音',
    coverFile: 'pl-night.svg',
    description: '灯关掉以后，让这些歌替你保管心事。适合夜晚、耳机与一个人的房间。',
    creator: { id: 'fm-curator-night', name: '夜航员' },
    tags: ['夜晚', 'R&B', '独立'],
    playCount: 864_000,
    songIds: ['s-006', 's-023', 's-016', 's-002', 's-012', 's-009', 's-007', 's-008'],
  },
  {
    id: 'pl-commute',
    name: '通勤路上 · 给清晨一点节拍',
    coverFile: 'pl-commute.svg',
    description: '地铁、公交与早八人的清醒歌单，节拍轻快但不吵闹。',
    creator: { id: 'fm-curator-commute', name: '早班列车' },
    tags: ['通勤', '流行', '电子'],
    playCount: 532_000,
    songIds: ['s-004', 's-010', 's-022', 's-008', 's-017', 's-020', 's-021', 's-001'],
  },
  {
    id: 'pl-rain',
    name: '雨天窗边 · 适合发呆的十首歌',
    coverFile: 'pl-rain.svg',
    description: '雨声是天然的鼓点，这些歌适合配一杯热茶，在窗边慢慢发呆。',
    creator: { id: 'fm-curator-rain', name: '气象站' },
    tags: ['雨天', '民谣', '独立'],
    playCount: 671_000,
    songIds: ['s-003', 's-011', 's-018', 's-019', 's-026', 's-001', 's-005', 's-013'],
  },
  {
    id: 'pl-focus',
    name: '专注时刻 · 把音量调到刚好',
    coverFile: 'pl-focus.svg',
    description: '少一点人声，多一点呼吸感。写代码、读书、发呆时都可以循环。',
    creator: { id: 'fm-curator-focus', name: '白噪音计划' },
    tags: ['专注', '电子', '轻音乐'],
    playCount: 445_000,
    songIds: ['s-007', 's-020', 's-002', 's-005', 's-015', 's-021'],
  },
  {
    id: 'pl-folk',
    name: '民谣拾光 · 把故事唱给晚风',
    coverFile: 'pl-folk.svg',
    description: '吉他和弦里藏着普通人的四季，适合一个人慢慢听。',
    creator: { id: 'fm-curator-folk', name: '拾光者' },
    tags: ['民谣', '华语', '叙事'],
    playCount: 728_000,
    songIds: ['s-001', 's-003', 's-009', 's-011', 's-018', 's-019', 's-026', 's-021'],
  },
  {
    id: 'pl-weekend',
    name: '周末慢拍 · 咖啡与唱片的下午',
    coverFile: 'pl-weekend.svg',
    description: '不用设闹钟的周末，阳光、咖啡和一张慢慢转的唱片。',
    creator: { id: 'fm-curator-weekend', name: '三点半俱乐部' },
    tags: ['周末', '城市流行', '放松'],
    playCount: 389_000,
    songIds: ['s-004', 's-010', 's-013', 's-014', 's-017', 's-022', 's-023', 's-006'],
  },
  {
    id: 'pl-tokyo',
    name: '城市夜行 · 霓虹与晚风',
    coverFile: 'cover-tokyo.svg',
    description: '从东京的街角到你的耳机，城市流行与合成器交织的夜行路线。',
    creator: { id: 'fm-curator-tokyo', name: '夜行巴士' },
    tags: ['日系', '城市流行', '夜晚'],
    playCount: 596_000,
    songIds: ['s-012', 's-020', 's-004', 's-002', 's-008', 's-013', 's-005'],
  },
];

export const CATALOG_PLAYLISTS: Playlist[] = PLAYLIST_SEEDS.map((seed) => ({
  id: seed.id,
  name: seed.name,
  cover: cover(seed.coverFile),
  description: seed.description,
  creator: seed.creator,
  tags: seed.tags,
  playCount: seed.playCount,
  songIds: seed.songIds.filter((id) => songMap.has(id)),
  subtitle: seed.subtitle,
}));

const playlistMap = new Map(CATALOG_PLAYLISTS.map((playlist) => [playlist.id, playlist]));

export const HOME_BANNER: Banner = {
  id: 'bn-daily',
  eyebrow: 'DAILY MIX · 为你而选',
  title: '沿着晚风，走一段慢路',
  description: '十首歌，陪你从黄昏走到夜色深处。有民谣的温柔，也有城市夜晚的微光。',
  playlistId: 'pl-daily',
  coverIds: ['s-001', 's-012'],
  tags: ['民谣', '城市流行', '夜晚'],
};

export function getCatalogSong(id: string): Song | undefined {
  return songMap.get(id);
}

export function getCatalogSongs(ids: string[]): Song[] {
  return ids.map((id) => songMap.get(id)).filter((song): song is Song => Boolean(song));
}

export function getCatalogPlaylist(id: string): Playlist | undefined {
  return playlistMap.get(id);
}

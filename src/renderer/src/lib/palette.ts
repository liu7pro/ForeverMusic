import { hashString } from './format';

export interface AlbumTone {
  /** 主氛围色 */
  a: string;
  /** 辅氛围色 / 高亮 */
  b: string;
}

const ALBUM_TONES: Record<string, AlbumTone> = {
  'al-guitusheng': { a: '#C8613D', b: '#E7B37A' },
  'al-yehang': { a: '#4652B8', b: '#F2C56B' },
  'al-jiuxiang': { a: '#B75D3F', b: '#D8B78C' },
  'al-wuhou': { a: '#2E95A8', b: '#F2C84B' },
  'al-chaoxi': { a: '#1F7C80', b: '#8FD6C9' },
  'al-yeban': { a: '#8A3D77', b: '#F1B25F' },
  'al-touming': { a: '#2C8E8A', b: '#B8EC9B' },
  'al-tokyo': { a: '#E76560', b: '#F6B86C' },
  'al-porch': { a: '#3A5375', b: '#F3B65F' },
  'al-paperplanes': { a: '#3C5AA8', b: '#E0633D' },
  'al-luori': { a: '#D45F3C', b: '#F4C28A' },
  'pl-daily': { a: '#E7774F', b: '#E9D7A7' },
  'pl-night': { a: '#3B4BA8', b: '#E9B97A' },
  'pl-commute': { a: '#2D4C9A', b: '#F2C84B' },
  'pl-rain': { a: '#52667A', b: '#D7B36F' },
  'pl-focus': { a: '#3E7A69', b: '#E2D18A' },
  'pl-folk': { a: '#B5763F', b: '#F2D9A6' },
  'pl-weekend': { a: '#D9855A', b: '#F6E2D2' },
};

const FALLBACK_TONES: AlbumTone[] = [
  { a: '#B8663F', b: '#E9C58A' },
  { a: '#3C5C9E', b: '#E6C36B' },
  { a: '#2B7C72', b: '#A8E3CC' },
  { a: '#7C4A86', b: '#F0AFBE' },
  { a: '#556B2F', b: '#D9D58B' },
  { a: '#9A4E4E', b: '#F2C3A0' },
];

export function getAlbumTone(key: string | undefined): AlbumTone {
  if (key && ALBUM_TONES[key]) return ALBUM_TONES[key];
  return FALLBACK_TONES[hashString(key ?? 'forever-music') % FALLBACK_TONES.length];
}

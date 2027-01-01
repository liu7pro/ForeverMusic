import type { CSSProperties } from 'react';
import { cx, hashString, initialsOf } from '@/lib/format';

const AVATAR_TONES = ['sage', 'amber', 'plum', 'blue', 'terra', 'teal'];

interface ArtistAvatarProps {
  name: string;
  size?: number;
  className?: string;
}

/** 无外链头像依赖的歌手 / 用户头像：可复现的色调 + 首字母，风格与 Material tonal 一致 */
export function ArtistAvatar({ name, size = 64, className }: ArtistAvatarProps) {
  const tone = AVATAR_TONES[hashString(name) % AVATAR_TONES.length];
  const style = {
    width: `${size}px`,
    height: `${size}px`,
    fontSize: `${Math.max(12, Math.round(size * 0.34))}px`,
  } as CSSProperties;
  return (
    <span
      className={cx('artist-avatar', `artist-avatar--${tone}`, className)}
      style={style}
      aria-hidden="true"
    >
      {initialsOf(name)}
    </span>
  );
}

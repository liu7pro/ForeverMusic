import type { ReactNode, SVGProps } from 'react';
import { cx } from '@/lib/format';

export type IconName =
  | 'home'
  | 'search'
  | 'favorite'
  | 'favoriteFilled'
  | 'queueMusic'
  | 'lyrics'
  | 'play'
  | 'pause'
  | 'skipPrev'
  | 'skipNext'
  | 'shuffle'
  | 'repeat'
  | 'repeatOne'
  | 'volumeHigh'
  | 'volumeLow'
  | 'volumeOff'
  | 'add'
  | 'edit'
  | 'delete'
  | 'moreVert'
  | 'moreHoriz'
  | 'close'
  | 'chevronLeft'
  | 'chevronRight'
  | 'chevronDown'
  | 'expand'
  | 'recenter'
  | 'musicNote'
  | 'person'
  | 'login'
  | 'logout'
  | 'settings'
  | 'check'
  | 'checkCircle'
  | 'error'
  | 'cloudOff'
  | 'refresh'
  | 'timer'
  | 'playlistAdd'
  | 'queuePlayNext'
  | 'history'
  | 'trendingUp'
  | 'album'
  | 'arrowForward'
  | 'headphones'
  | 'equalizer'
  | 'lock'
  | 'qrCode'
  | 'phone'
  | 'sun'
  | 'moon'
  | 'monitor'
  | 'info'
  | 'dragHandle'
  | 'download'
  | 'mail'
  | 'message';

const ICONS: Record<IconName, ReactNode> = {
  home: <path d="M4 10.7 12 4l8 6.7V19a1.5 1.5 0 0 1-1.5 1.5h-3.8v-5.6H9.3v5.6H5.5A1.5 1.5 0 0 1 4 19z" />,
  search: (
    <>
      <circle cx="11" cy="11" r="6.7" />
      <path d="m16 16 4.3 4.3" />
    </>
  ),
  favorite: (
    <path d="M12 20.2 5.1 13.6a4.5 4.5 0 0 1 6.4-6.3l.5.5.5-.5a4.5 4.5 0 0 1 6.4 6.3z" />
  ),
  favoriteFilled: (
    <path
      d="M12 20.2 5.1 13.6a4.5 4.5 0 0 1 6.4-6.3l.5.5.5-.5a4.5 4.5 0 0 1 6.4 6.3z"
      fill="currentColor"
      stroke="none"
    />
  ),
  queueMusic: (
    <>
      <path d="M4 6h10M4 11h10M4 16h6" />
      <path d="M15 16.5V7l5-1.3v9.5" />
      <circle cx="13" cy="16.8" r="2" />
      <circle cx="18" cy="15.5" r="2" />
    </>
  ),
  lyrics: (
    <>
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3M9 21h6" />
    </>
  ),
  play: (
    <path
      d="M7.5 5.3v13.4a.8.8 0 0 0 1.2.7l11-6.7a.8.8 0 0 0 0-1.4l-11-6.7a.8.8 0 0 0-1.2.7Z"
      fill="currentColor"
      stroke="none"
    />
  ),
  pause: (
    <>
      <rect x="6.5" y="5" width="4" height="14" rx="1.2" fill="currentColor" stroke="none" />
      <rect x="13.5" y="5" width="4" height="14" rx="1.2" fill="currentColor" stroke="none" />
    </>
  ),
  skipPrev: (
    <>
      <path
        d="M18.5 5.6v12.8a.7.7 0 0 1-1.1.6L7.8 12.6a.7.7 0 0 1 0-1.2L17.4 5a.7.7 0 0 1 1.1.6Z"
        fill="currentColor"
        stroke="none"
      />
      <rect x="4.5" y="5" width="2.3" height="14" rx="1" fill="currentColor" stroke="none" />
    </>
  ),
  skipNext: (
    <>
      <path
        d="M5.5 5.6v12.8a.7.7 0 0 0 1.1.6l9.6-6.4a.7.7 0 0 0 0-1.2L6.6 5a.7.7 0 0 0-1.1.6Z"
        fill="currentColor"
        stroke="none"
      />
      <rect x="17.2" y="5" width="2.3" height="14" rx="1" fill="currentColor" stroke="none" />
    </>
  ),
  shuffle: (
    <>
      <path d="M3.5 7.5h3.2c1.3 0 2.5.6 3.3 1.7l3.8 5.6c.8 1.1 2 1.7 3.3 1.7h3.4" />
      <path d="M17.5 4.5 20.5 7.5l-3 3" />
      <path d="M3.5 16.5h3.2c1.2 0 2.3-.5 3.1-1.4" />
      <path d="M14.2 8.9c.8-.9 1.9-1.4 3.1-1.4h3.2" />
      <path d="M17.5 13.5l3 3-3 3" />
    </>
  ),
  repeat: (
    <>
      <path d="M4 11V9.5A2.5 2.5 0 0 1 6.5 7h11.2" />
      <path d="m14.8 4 3.2 3-3.2 3" />
      <path d="M20 13v1.5a2.5 2.5 0 0 1-2.5 2.5H6.3" />
      <path d="m9.2 20-3.2-3 3.2-3" />
    </>
  ),
  repeatOne: (
    <>
      <path d="M4 11V9.5A2.5 2.5 0 0 1 6.5 7h11.2" />
      <path d="m14.8 4 3.2 3-3.2 3" />
      <path d="M20 13v1.5a2.5 2.5 0 0 1-2.5 2.5H6.3" />
      <path d="m9.2 20-3.2-3 3.2-3" />
      <path d="M11.2 10.3 12.5 9.4v5.2" />
    </>
  ),
  volumeHigh: (
    <>
      <path d="M3.5 9.6h3.4l4.4-3.9v12.6l-4.4-3.9H3.5z" fill="currentColor" stroke="currentColor" />
      <path d="M15 9a4.4 4.4 0 0 1 0 6M17.7 6.4a8 8 0 0 1 0 11.2" />
    </>
  ),
  volumeLow: (
    <>
      <path d="M3.5 9.6h3.4l4.4-3.9v12.6l-4.4-3.9H3.5z" fill="currentColor" stroke="currentColor" />
      <path d="M15 9a4.4 4.4 0 0 1 0 6" />
    </>
  ),
  volumeOff: (
    <>
      <path d="M3.5 9.6h3.4l4.4-3.9v12.6l-4.4-3.9H3.5z" fill="currentColor" stroke="currentColor" />
      <path d="m15.2 9.5 5 5M20.2 9.5l-5 5" />
    </>
  ),
  add: <path d="M12 5v14M5 12h14" />,
  edit: (
    <>
      <path d="M4 20h4.2L19.3 8.9a1.8 1.8 0 0 0 0-2.6l-1.6-1.6a1.8 1.8 0 0 0-2.6 0L4 15.8z" />
      <path d="m13.8 6.4 3.8 3.8" />
    </>
  ),
  delete: (
    <path d="M4.5 7h15M9.5 7V4.8h5V7M6.5 7l.9 12a1.5 1.5 0 0 0 1.5 1.4h6.2a1.5 1.5 0 0 0 1.5-1.4l.9-12M10 11v5.5M14 11v5.5" />
  ),
  moreVert: (
    <>
      <circle cx="12" cy="5.5" r="1.8" fill="currentColor" stroke="none" />
      <circle cx="12" cy="12" r="1.8" fill="currentColor" stroke="none" />
      <circle cx="12" cy="18.5" r="1.8" fill="currentColor" stroke="none" />
    </>
  ),
  moreHoriz: (
    <>
      <circle cx="5.5" cy="12" r="1.8" fill="currentColor" stroke="none" />
      <circle cx="12" cy="12" r="1.8" fill="currentColor" stroke="none" />
      <circle cx="18.5" cy="12" r="1.8" fill="currentColor" stroke="none" />
    </>
  ),
  close: <path d="m6 6 12 12M18 6 6 18" />,
  chevronLeft: <path d="m14.5 5.5-6.5 6.5 6.5 6.5" />,
  chevronRight: <path d="m9.5 5.5 6.5 6.5-6.5 6.5" />,
  chevronDown: <path d="m5.5 9.5 6.5 6.5 6.5-6.5" />,
  expand: <path d="M14 4h6v6M20 4l-7.5 7.5M10 20H4v-6M4 20l7.5-7.5" />,
  recenter: (
    <>
      <circle cx="12" cy="12" r="6.5" />
      <circle cx="12" cy="12" r="2" fill="currentColor" stroke="none" />
      <path d="M12 2v4M12 18v4M2 12h4M18 12h4" />
    </>
  ),
  musicNote: (
    <>
      <path d="M9 18V5.5l10-2v12" />
      <circle cx="6.5" cy="18" r="2.5" />
      <circle cx="16.5" cy="15.5" r="2.5" />
    </>
  ),
  person: (
    <>
      <circle cx="12" cy="8" r="4" />
      <path d="M4.5 20.5c.8-4 3.8-6 7.5-6s6.7 2 7.5 6" />
    </>
  ),
  login: <path d="M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4M10 8l4 4-4 4M14 12H4" />,
  logout: <path d="M10 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h4M15 8l4 4-4 4M19 12H9" />,
  settings: (
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3h.1a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9v.1a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
    </>
  ),
  check: <path d="m5 12.5 4.5 4.5L19 7.5" />,
  checkCircle: (
    <>
      <circle cx="12" cy="12" r="8.8" />
      <path d="m8 12.2 2.8 2.8 5.4-5.7" />
    </>
  ),
  error: (
    <>
      <circle cx="12" cy="12" r="8.8" />
      <path d="M12 7.5v5.3M12 16.3h.01" />
    </>
  ),
  cloudOff: (
    <>
      <path d="M4 4l16 16" />
      <path d="M8.5 6.6A6 6 0 0 1 18 11.2a4.2 4.2 0 0 1 2.4 1.4M17 17.5H7a4.5 4.5 0 0 1-1.3-8.8" />
    </>
  ),
  refresh: (
    <>
      <path d="M20 11a8 8 0 0 0-14.3-4.5L4 8.5" />
      <path d="M4 4v4.5h4.5" />
      <path d="M4 13a8 8 0 0 0 14.3 4.5L20 15.5" />
      <path d="M20 20v-4.5h-4.5" />
    </>
  ),
  timer: (
    <>
      <circle cx="12" cy="13" r="7.5" />
      <path d="M12 9v4.2l2.7 1.7M9.5 3h5M12 3v2.5" />
    </>
  ),
  playlistAdd: (
    <>
      <path d="M4 6h10M4 11h10M4 16h6" />
      <path d="M17 15v6M14 18h6" />
    </>
  ),
  queuePlayNext: (
    <>
      <path d="M4 6h10M4 11h10M4 16h6" />
      <path d="m15 13 5 3.5-5 3.5z" fill="currentColor" stroke="none" />
    </>
  ),
  history: (
    <>
      <path d="M4 12a8 8 0 1 0 2.3-5.6L4 8.5" />
      <path d="M4 4v4.5h4.5M12 8v4.3l2.8 1.8" />
    </>
  ),
  trendingUp: (
    <>
      <path d="m4 16 5.5-5.5 3.5 3.5L20 7.5" />
      <path d="M15 7.5h5v5" />
    </>
  ),
  album: (
    <>
      <circle cx="12" cy="12" r="8.8" />
      <circle cx="12" cy="12" r="2.6" />
    </>
  ),
  arrowForward: <path d="M4 12h15M13 6l6 6-6 6" />,
  headphones: (
    <>
      <path d="M4 14.5v-2.7a8 8 0 0 1 16 0v2.7" />
      <rect x="3.5" y="13.5" width="4.2" height="6.2" rx="2" />
      <rect x="16.3" y="13.5" width="4.2" height="6.2" rx="2" />
    </>
  ),
  equalizer: <path d="M5 19v-8M9.5 19V5M14 19v-8M18.5 19V9" />,
  lock: (
    <>
      <rect x="5" y="10.5" width="14" height="10" rx="2.5" />
      <path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" />
    </>
  ),
  qrCode: (
    <>
      <rect x="4" y="4" width="6.5" height="6.5" rx="1" />
      <rect x="13.5" y="4" width="6.5" height="6.5" rx="1" />
      <rect x="4" y="13.5" width="6.5" height="6.5" rx="1" />
      <path d="M13.5 13.5h3v3h-3zM18 18h2v2h-2zM18 13.5h2M13.5 18v2" />
    </>
  ),
  phone: (
    <>
      <rect x="7" y="3" width="10" height="18" rx="2.5" />
      <path d="M11 18h2" />
    </>
  ),
  sun: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2.5V5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M18.7 5.3l-1.8 1.8M7.1 16.9l-1.8 1.8" />
    </>
  ),
  moon: <path d="M20 14.5A8.2 8.2 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5Z" />,
  monitor: (
    <>
      <rect x="3" y="4.2" width="18" height="12" rx="2" />
      <path d="M8.5 20h7M12 16.2V20" />
    </>
  ),
  info: (
    <>
      <circle cx="12" cy="12" r="8.8" />
      <path d="M12 11v5.2M12 7.8h.01" />
    </>
  ),
  dragHandle: (
    <>
      <circle cx="9" cy="7" r="1.5" fill="currentColor" stroke="none" />
      <circle cx="15" cy="7" r="1.5" fill="currentColor" stroke="none" />
      <circle cx="9" cy="12" r="1.5" fill="currentColor" stroke="none" />
      <circle cx="15" cy="12" r="1.5" fill="currentColor" stroke="none" />
      <circle cx="9" cy="17" r="1.5" fill="currentColor" stroke="none" />
      <circle cx="15" cy="17" r="1.5" fill="currentColor" stroke="none" />
    </>
  ),
  download: (
    <>
      <path d="M12 4v11" />
      <path d="m7.5 10.8 4.5 4.4 4.5-4.4" />
      <path d="M5 19.2h14" />
    </>
  ),
  mail: (
    <>
      <rect x="3.5" y="5.5" width="17" height="13" rx="2.5" />
      <path d="m4.5 7.5 7.5 5.6 7.5-5.6" />
    </>
  ),
  message: (
    <path d="M4.5 5.5h15a1 1 0 0 1 1 1v9.6a1 1 0 0 1-1 1H10l-4.4 3.1a.5.5 0 0 1-.8-.4v-2.7H4.5a1 1 0 0 1-1-1V6.5a1 1 0 0 1 1-1Z" />
  ),
};

interface IconProps extends Omit<SVGProps<SVGSVGElement>, 'name'> {
  name: IconName;
  size?: number;
  strokeWidth?: number;
}

export function Icon({ name, size = 22, strokeWidth = 1.8, className, ...rest }: IconProps) {
  return (
    <svg
      className={cx('icon', className)}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...rest}
    >
      {ICONS[name]}
    </svg>
  );
}

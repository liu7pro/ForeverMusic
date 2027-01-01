import { useEffect, useState } from 'react';
import { cx } from '@/lib/format';
import { Icon } from './Icon';

interface CoverProps {
  src?: string;
  alt: string;
  className?: string;
  lazy?: boolean;
}

/** 统一封面组件：加载失败时退回音符占位，避免破图 */
export function Cover({ src, alt, className, lazy = true }: CoverProps) {
  const [failed, setFailed] = useState(false);
  // 切歌 / 换封面时重置失败状态，避免上一张封面的错误状态一直沿用
  useEffect(() => {
    setFailed(false);
  }, [src]);
  const showImage = Boolean(src) && !failed;
  return (
    <span className={cx('cover', className)}>
      {showImage ? (
        <img
          src={src}
          alt={alt}
          loading={lazy ? 'lazy' : 'eager'}
          decoding="async"
          draggable={false}
          onError={() => setFailed(true)}
        />
      ) : (
        <span className="cover-fallback" aria-label={alt} role="img">
          <Icon name="musicNote" size={26} />
        </span>
      )}
    </span>
  );
}

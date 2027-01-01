interface BrandMarkProps {
  size?: number;
  className?: string;
  /** light：用于深色 / 深绿背景上的反白版本 */
  variant?: 'default' | 'light';
}

/** ForeverMusic 品牌标记：一张被晚风轻轻推动的唱片，琥珀色小点像远处的灯 */
export function BrandMark({ size = 40, className, variant = 'default' }: BrandMarkProps) {
  const light = variant === 'light';
  const plate = light ? '#F4EEE2' : 'var(--primary)';
  const ink = light ? '#17332C' : 'var(--on-primary)';
  const accent = light ? '#E7774F' : '#F4B860';
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      aria-hidden="true"
    >
      <rect width="48" height="48" rx="14" fill={plate} />
      <circle cx="24" cy="25" r="13.5" stroke={ink} strokeOpacity="0.34" strokeWidth="1.2" />
      <circle cx="24" cy="25" r="8.5" stroke={ink} strokeWidth="2.1" />
      <circle cx="24" cy="25" r="2.8" fill={ink} />
      <circle cx="35.5" cy="12.5" r="3" fill={accent} />
    </svg>
  );
}

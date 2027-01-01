import {
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
} from 'react';
import { cx } from '@/lib/format';

interface SliderProps {
  value: number;
  min?: number;
  max: number;
  onChange?: (value: number) => void;
  onCommit?: (value: number) => void;
  ariaLabel: string;
  valueText?: string;
  step?: number;
  buffered?: number;
  size?: 'sm' | 'md' | 'lg';
  tone?: 'default' | 'light';
  disabled?: boolean;
  className?: string;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * Material 3 风格滑块：支持指针拖动、点击定位与键盘调节。
 * 拖动过程中只触发 onChange（可用于实时预览），释放时触发 onCommit（用于真正 seek）。
 */
export function Slider({
  value,
  min = 0,
  max,
  onChange,
  onCommit,
  ariaLabel,
  valueText,
  step,
  buffered,
  size = 'md',
  tone = 'default',
  disabled = false,
  className,
}: SliderProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [dragValue, setDragValue] = useState<number | null>(null);
  const dragValueRef = useRef<number | null>(null);

  const safeMax = max > min ? max : min + 1;
  const clampedValue = clamp(Number.isFinite(value) ? value : min, min, safeMax);
  const displayValue = dragValue ?? clampedValue;
  const ratio = clamp((displayValue - min) / (safeMax - min), 0, 1);
  const bufferedRatio =
    buffered !== undefined && Number.isFinite(buffered)
      ? clamp((buffered - min) / (safeMax - min), 0, 1)
      : 0;
  const keyboardStep = step ?? (safeMax - min) / 100;

  const valueFromPointer = (clientX: number): number => {
    const track = trackRef.current;
    if (!track) return clampedValue;
    const rect = track.getBoundingClientRect();
    if (rect.width <= 0) return clampedValue;
    const nextRatio = clamp((clientX - rect.left) / rect.width, 0, 1);
    const raw = min + nextRatio * (safeMax - min);
    if (step && step > 0) {
      return clamp(Math.round(raw / step) * step, min, safeMax);
    }
    return clamp(raw, min, safeMax);
  };

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (disabled || event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    event.currentTarget.focus({ preventScroll: true });
    const next = valueFromPointer(event.clientX);
    dragValueRef.current = next;
    setDragValue(next);
    onChange?.(next);
  };

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (disabled || dragValueRef.current === null) return;
    const next = valueFromPointer(event.clientX);
    dragValueRef.current = next;
    setDragValue(next);
    onChange?.(next);
  };

  const finishDrag = (event: PointerEvent<HTMLDivElement>, commit: boolean) => {
    if (dragValueRef.current === null) return;
    const finalValue = valueFromPointer(event.clientX);
    dragValueRef.current = null;
    setDragValue(null);
    if (commit) {
      onChange?.(finalValue);
      onCommit?.(finalValue);
    }
    try {
      event.currentTarget.releasePointerCapture(event.pointerId);
    } catch {
      // ignore
    }
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (disabled) return;
    let next: number | null = null;
    if (event.key === 'ArrowRight' || event.key === 'ArrowUp') next = clampedValue + keyboardStep;
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') next = clampedValue - keyboardStep;
    else if (event.key === 'PageUp') next = clampedValue + keyboardStep * 10;
    else if (event.key === 'PageDown') next = clampedValue - keyboardStep * 10;
    else if (event.key === 'Home') next = min;
    else if (event.key === 'End') next = safeMax;
    if (next === null) return;
    event.preventDefault();
    const finalValue = clamp(next, min, safeMax);
    onChange?.(finalValue);
    onCommit?.(finalValue);
  };

  const style = {
    '--ratio': `${(ratio * 100).toFixed(3)}%`,
    '--buffer': `${(bufferedRatio * 100).toFixed(3)}%`,
  } as CSSProperties;

  return (
    <div
      className={cx(
        'slider',
        `slider--${size}`,
        `slider--${tone}`,
        dragValue !== null && 'is-dragging',
        disabled && 'is-disabled',
        className,
      )}
      style={style}
      role="slider"
      tabIndex={disabled ? -1 : 0}
      aria-label={ariaLabel}
      aria-valuemin={min}
      aria-valuemax={safeMax}
      aria-valuenow={Number(displayValue.toFixed(2))}
      aria-valuetext={valueText}
      aria-disabled={disabled}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={(event) => finishDrag(event, true)}
      onPointerCancel={(event) => finishDrag(event, false)}
      onKeyDown={handleKeyDown}
    >
      <div className="slider-track" ref={trackRef}>
        {buffered !== undefined && <div className="slider-buffer" />}
        <div className="slider-fill" />
        <div className="slider-thumb" />
      </div>
    </div>
  );
}

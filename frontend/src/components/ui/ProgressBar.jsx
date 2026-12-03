import { cn } from './cn';

/**
 * 진행 막대. value(0~100)를 주면 그만큼 채우고, 주지 않으면 끝을 알 수 없는 작업으로 보고
 * 막대가 좌우로 흐르는 모양을 보여 줍니다.
 */
export default function ProgressBar({ value, label, className }) {
  const known = typeof value === 'number' && Number.isFinite(value);
  const percent = known ? Math.min(100, Math.max(0, Math.round(value))) : undefined;

  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={percent}
      className={cn('relative h-2 w-full overflow-hidden rounded-full bg-primary-100 dark:bg-primary-500/20', className)}
    >
      <div
        className={cn(
          'h-full rounded-full bg-primary-600 dark:bg-primary-400',
          known ? 'transition-[width] duration-300 ease-out' : 'absolute inset-y-0 w-1/3 progress-indeterminate'
        )}
        style={known ? { width: `${percent}%` } : undefined}
      />
    </div>
  );
}

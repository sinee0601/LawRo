import { cn } from './cn';

/**
 * 내용이 들어올 자리를 미리 보여 주는 회색 블록.
 * 목록을 불러오는 동안 화면이 비거나 튀지 않게 합니다. 모양은 className 으로 정합니다.
 */
export default function Skeleton({ className }) {
  return (
    <span
      aria-hidden="true"
      className={cn('block animate-pulse rounded-md bg-line dark:bg-white/10', className)}
    />
  );
}

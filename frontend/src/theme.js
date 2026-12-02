// 테마(시스템/라이트/다크) 저장과 적용.
// 'system' 은 저장값을 지워 두는 것으로 표현합니다. 저장값이 없으면 기기 설정을 따릅니다.
// index.html 의 인라인 스크립트가 첫 화면 전에 같은 규칙으로 .dark 클래스를 붙이므로,
// 여기 로직을 바꾸면 그 스크립트도 함께 맞춰 주세요.

const STORAGE_KEY = 'theme';
const DARK_QUERY = '(prefers-color-scheme: dark)';

function prefersDark() {
  return typeof window !== 'undefined' && Boolean(window.matchMedia?.(DARK_QUERY).matches);
}

/** 사용자가 고른 값: 'system' | 'light' | 'dark' */
export function getThemePreference() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {
    // 저장소를 쓸 수 없는 환경(사생활 보호 모드 등)
  }
  return 'system';
}

/** 실제로 적용할 테마: 'light' | 'dark' */
export function getTheme() {
  const preference = getThemePreference();
  if (preference !== 'system') return preference;
  return prefersDark() ? 'dark' : 'light';
}

/** <html> 에 .dark 클래스와 color-scheme 을 반영합니다. */
export function applyTheme(theme) {
  const root = document.documentElement;
  root.classList.toggle('dark', theme === 'dark');
  root.style.colorScheme = theme;
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute('content', theme === 'dark' ? '#0f1115' : '#f9fafb');
}

/** 테마를 저장하고 바로 적용합니다. preference: 'system' | 'light' | 'dark' */
export function setTheme(preference) {
  try {
    if (preference === 'light' || preference === 'dark') {
      localStorage.setItem(STORAGE_KEY, preference);
    } else {
      localStorage.removeItem(STORAGE_KEY);
    }
  } catch {
    // 저장에 실패해도 이번 세션에는 적용
  }
  applyTheme(getTheme());
}

/** '기기 설정 따르기' 상태에서 기기의 라이트/다크가 바뀌면 바로 따라갑니다. */
export function watchSystemTheme() {
  const media = typeof window !== 'undefined' ? window.matchMedia?.(DARK_QUERY) : null;
  if (!media) return;
  media.addEventListener?.('change', () => {
    if (getThemePreference() === 'system') applyTheme(getTheme());
  });
}

import { useState } from 'react';
import { settingsAPI } from '../services/api';
import useAuthStore from '../store/authStore';
import { Check, Sun, Moon, MonitorSmartphone } from 'lucide-react';
import { Alert } from '../components/ui';
import AppLayout from '../components/layout/AppLayout';
import { getThemePreference, setTheme } from '../theme';
import useTranslation from '../hooks/useTranslation';


export default function ThemePage() {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const { t } = useTranslation();
  const [selectedTheme, setSelectedTheme] = useState(getThemePreference);
  const [isSaving, setIsSaving] = useState(false);

  const themes = [
    {
      code: 'system',
      name: t('theme.system'),
      description: t('theme.systemDesc'),
      icon: MonitorSmartphone,
      // 미리보기는 라이트·다크 두 칸을 나란히 보여 줍니다 (아래 previewsOf).
    },
    {
      code: 'light',
      name: t('theme.light'),
      description: t('theme.lightDesc'),
      preview: t('theme.lightPreview'),
      icon: Sun,
      // 미리보기는 현재 테마와 상관없이 고정 색으로 보여 줍니다.
      bgColor: 'bg-white',
      textColor: 'text-gray-900',
      borderColor: 'border-gray-200',
    },
    {
      code: 'dark',
      name: t('theme.dark'),
      description: t('theme.darkDesc'),
      preview: t('theme.darkPreview'),
      icon: Moon,
      bgColor: 'bg-gray-900',
      textColor: 'text-white',
      borderColor: 'border-gray-700',
    },
  ];

  const previewsOf = (theme) =>
    theme.code === 'system' ? themes.filter((item) => item.code !== 'system') : [theme];

  const handleSaveTheme = async (theme) => {
    // 화면에는 바로 적용하고, 선택한 자리에 머물며 체크 표시만 바꿉니다.
    setTheme(theme);
    setSelectedTheme(theme);
    // 계정에는 라이트/다크만 저장할 수 있어서, '기기 설정 따르기'는 이 기기에만 저장합니다.
    if (isAuthenticated && theme !== 'system') {
      setIsSaving(true);
      try {
        await settingsAPI.updateTheme(theme);
      } catch (error) {
        // 서버 저장에 실패해도 이 기기에서는 선택한 테마가 유지됩니다.
        console.warn('테마를 계정에 저장하지 못했습니다.', error);
      } finally {
        setIsSaving(false);
      }
    }
  };

  return (
    <AppLayout title={t('theme.title')} showBack width="narrow">
        {/* 테마 선택 카드 */}
        <div className="grid gap-3 mb-6">
          {themes.map((theme) => {
            const ThemeIcon = theme.icon;
            return (
              <button
                key={theme.code}
                type="button"
                onClick={() => handleSaveTheme(theme.code)}
                disabled={isSaving}
                aria-pressed={selectedTheme === theme.code}
                className={`w-full p-4 rounded-2xl border-2 transition-all ${
                  selectedTheme === theme.code
                    ? 'border-primary-600 bg-primary-50 dark:bg-primary-500/10'
                    : 'border-line bg-surface hover:border-line-strong'
                } disabled:opacity-50`}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="w-12 h-12 rounded-xl flex items-center justify-center border-2 border-line">
                      <ThemeIcon className="w-6 h-6 text-ink" />
                    </div>
                    <div className="text-left">
                      <p className="text-ink font-bold">{theme.name}</p>
                      <p className="text-xs text-ink-muted">{theme.description}</p>
                    </div>
                  </div>

                  {selectedTheme === theme.code && (
                    <div className="w-6 h-6 bg-primary-600 rounded-full flex items-center justify-center">
                      <Check className="w-4 h-4 text-white" />
                    </div>
                  )}
                </div>

                {/* 테마 미리보기 */}
                <div className="mt-3 flex gap-2">
                  {previewsOf(theme).map((preview) => (
                    <div
                      key={preview.code}
                      className={`flex-1 h-20 rounded-lg border ${preview.borderColor} ${preview.bgColor} flex items-center justify-center`}
                    >
                      <div className="text-center">
                        <p className={`text-xs font-medium ${preview.textColor}`}>{t('theme.preview')}</p>
                        <p className={`text-xs ${preview.textColor} opacity-70`}>
                          {preview.preview}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </button>
            );
          })}
        </div>

        {/* 정보 메시지 */}
        <Alert tone="info" title={t('theme.infoTitle')}>
          {t('theme.infoBody')}
        </Alert>
      </AppLayout>
  );
}

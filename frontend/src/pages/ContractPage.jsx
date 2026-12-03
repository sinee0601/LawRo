import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { contractAPI } from '../services/api';
import { Camera, Upload, FileText, CheckCircle } from 'lucide-react';
import AppLayout from '../components/layout/AppLayout';
import { toast } from '../store/notifyStore';
import { Alert, Button, Card, ProgressBar } from '../components/ui';
import ContractAnalysisResult from '../components/ContractAnalysisResult';
import useTranslation from '../hooks/useTranslation';
import { toServerCode } from '../i18n/languages';

export default function ContractPage() {
  const navigate = useNavigate();
  const { t, language } = useTranslation();
  const [file, setFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState(null); // For image preview
  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const progressRef = useRef(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);

  // Clean up object URL on component unmount to prevent memory leaks
  useEffect(() => {
    return () => {
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [previewUrl]);

  // 분석을 시작하면 진행 상자가 화면 아래에 가려지지 않도록 보이는 곳까지 스크롤합니다.
  const isWorking = isUploading || isAnalyzing;
  useEffect(() => {
    if (isWorking) progressRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [isWorking]);

  // 사용자 정보 가져오기
  const userId = localStorage.getItem('userId') || 'default_user';
  // 분석 결과도 지금 앱 언어로 받습니다 (서버는 'korean' 같은 코드를 씁니다).
  const userLanguage = toServerCode(language);

  const handleFileChange = (e) => {
    if (e.target.files && e.target.files[0]) {
      handleFile(e.target.files[0]);
    }
  };

  const handleFile = (selectedFile) => {
    const allowedTypes = [
      'image/jpeg',
      'image/jpg',
      'image/png',
      'application/pdf',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    ];
    const maxSize = 10 * 1024 * 1024; // 10MB

    // Revoke previous URL if it exists
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
    }

    if (!allowedTypes.includes(selectedFile.type)) {
      setError(t('contract.new.invalidType'));
      setFile(null);
      setPreviewUrl(null);
      return;
    }

    if (selectedFile.size > maxSize) {
      setError(t('contract.new.tooLarge'));
      setFile(null);
      setPreviewUrl(null);
      return;
    }

    setFile(selectedFile);
    setError(null);
    setResult(null);

    // Create a preview URL only if the file is an image
    if (selectedFile.type.startsWith('image/')) {
      setPreviewUrl(URL.createObjectURL(selectedFile));
    } else {
      setPreviewUrl(null);
    }
  };

  const handleAnalyze = async () => {
    if (!file) return;

    setIsUploading(true);
    setUploadProgress(0);
    setError(null);

    try {
      // 1. 파일 업로드 (진행률 추적)
      const uploadData = await contractAPI.uploadContract(
        file,
        (percent) => setUploadProgress(Number.isFinite(percent) ? percent : 0),
        userId,
        userLanguage
      );
      const contractId = uploadData.contract_id;

      setIsUploading(false);
      setIsAnalyzing(true);

      // 2. 계약서 분석 (챗봇 통합)
      const analysisData = await contractAPI.analyzeWithChatbot(
        contractId,
        userId,
        userLanguage
      );

      setResult(analysisData);
      setIsAnalyzing(false);
    } catch (err) {
      setError(err.response?.data?.detail || t('contract.new.failed'));
      setIsUploading(false);
      setIsAnalyzing(false);
    }
  };
  
  const resetState = () => {
    setFile(null);
    setPreviewUrl(null);
    setResult(null);
    setError(null);
  };

  return (
    <AppLayout title={t('contract.new.title')} showBack>
        {!result ? (
          <div>
            {/* 모바일: 안내 → 미리보기 → 버튼 순서. PC: 왼쪽 미리보기, 오른쪽 안내와 버튼 */}
            <Card padding="lg" className="lg:grid lg:grid-cols-2 lg:grid-rows-[auto_1fr] lg:gap-x-10">
              <div className="lg:col-start-2 lg:row-start-1">
              <h2 className="text-lg font-bold text-ink mb-2">{t('contract.new.heading')}</h2>
              <p className="text-sm text-ink-muted mb-6">
                {t('contract.new.description')}
              </p>

              {error && (
                <Alert tone="danger" className="mb-4">{error}</Alert>
              )}

              </div>

              {/* 계약서 미리보기 영역 */}
              <div className="bg-surface-muted rounded-2xl aspect-[3/4] mb-6 lg:mb-0 lg:col-start-1 lg:row-start-1 lg:row-span-2 flex items-center justify-center overflow-hidden">
                {file ? (
                  previewUrl ? (
                    <img src={previewUrl} alt={t('contract.new.previewAlt')} className="w-full h-full object-contain" />
                  ) : (
                    <div className="text-center p-4">
                      <FileText className="w-16 h-16 text-primary-600 dark:text-primary-400 mx-auto mb-2" />
                      <p className="text-sm font-medium text-ink truncate">{file.name}</p>
                      <p className="text-xs text-ink-muted">{(file.size / 1024 / 1024).toFixed(2)} MB</p>
                    </div>
                  )
                ) : (
                  <p className="text-ink-subtle">{t('contract.new.previewPlaceholder')}</p>
                )}
              </div>

              <div className="lg:col-start-2 lg:row-start-2">
              {/* 파일이 선택되었을 때 삭제 버튼 표시 */}
              {file && (
                <div className="text-center mb-4">
                   <button
                      onClick={() => {
                        setFile(null);
                        setPreviewUrl(null);
                        setResult(null);
                      }}
                      className="text-sm text-danger hover:text-danger-hover font-medium"
                    >
                      {t('contract.new.removeFile')}
                    </button>
                </div>
              )}

              {/* 업로드 버튼 */}
              {!file && (
                <div className="grid grid-cols-2 gap-3">
                  <label className="flex flex-col items-center justify-center bg-primary-100 dark:bg-primary-500/20 hover:bg-primary-200 dark:hover:bg-primary-500/30 rounded-2xl p-6 cursor-pointer transition-colors">
                    <Upload className="w-8 h-8 text-primary-700 dark:text-primary-300 mb-2" />
                    <span className="text-sm font-medium text-primary-900 dark:text-primary-200">{t('contract.new.upload')}</span>
                    <input
                      type="file"
                      className="hidden"
                      accept="image/*,.pdf,.doc,.docx"
                      onChange={handleFileChange}
                    />
                  </label>

                  <label className="flex flex-col items-center justify-center bg-primary-100 dark:bg-primary-500/20 hover:bg-primary-200 dark:hover:bg-primary-500/30 rounded-2xl p-6 cursor-pointer transition-colors">
                    <Camera className="w-8 h-8 text-primary-700 dark:text-primary-300 mb-2" />
                    <span className="text-sm font-medium text-primary-900 dark:text-primary-200">{t('contract.new.camera')}</span>
                    <input
                      type="file"
                      className="hidden"
                      accept="image/*"
                      capture="environment"
                      onChange={handleFileChange}
                    />
                  </label>
                </div>
              )}

              <p className="mt-4 text-xs text-ink-subtle text-center lg:text-left">
                {t('contract.new.fileHint')}
              </p>

              {/* 분석 버튼 */}
              {file && !isUploading && !isAnalyzing && (
                <Button size="xl" fullWidth onClick={handleAnalyze} className="mt-6">
                  {t('contract.new.analyze')}
                </Button>
              )}

              {/* 진행 상태: 업로드는 실제 진행률, 분석은 끝을 알 수 없어 흐르는 막대 */}
              {(isUploading || isAnalyzing) && (
                <div ref={progressRef} className="mt-6 p-4 bg-primary-soft border border-primary-200 dark:border-primary-500/30 rounded-control" aria-live="polite">
                  <div className="flex items-baseline justify-between gap-3 mb-1">
                    <p className="font-medium text-ink">
                      {isUploading ? t('contract.new.uploadStep') : t('contract.new.analyzeStep')}
                    </p>
                    {isUploading && (
                      <span className="text-sm font-semibold tabular-nums text-primary-700 dark:text-primary-300">
                        {uploadProgress}%
                      </span>
                    )}
                  </div>
                  <p className="text-sm text-ink-muted mb-3">
                    {isUploading ? t('contract.new.uploading') : t('contract.new.analyzing')}
                  </p>
                  <ProgressBar
                    value={isUploading ? uploadProgress : undefined}
                    label={t('contract.new.working')}
                  />
                </div>
              )}
              </div>
            </Card>
          </div>

        ) : (
          <Card className="max-w-4xl mx-auto">
            <div className="flex items-center gap-2 mb-1">
              <CheckCircle className="w-6 h-6 text-success" />
              <h2 className="text-lg font-bold text-ink">{t('contract.new.resultTitle')}</h2>
            </div>
            <p className="text-sm text-ink-muted mb-5">
              {t('contract.new.analyzedOn', { date: new Date().toLocaleDateString(language) })}
            </p>

            <ContractAnalysisResult
              structured={result.structured_result}
              chatbotText={result.chatbot_analysis?.analysis}
            />

            {/* 액션 버튼 */}
            <div className="grid grid-cols-2 gap-2 sm:gap-3 mt-6">
              <Button
                variant="outline"
                onClick={() => toast.info(t('contract.new.exportPdfSoon'))}
              >
                {t('contract.new.exportPdf')}
              </Button>
              <Button
                onClick={() => {
                  // 분석 결과를 챗봇으로 전달
                  const contractData = {
                    structuredResult: result.structured_result,
                    chatbotAnalysis: result.chatbot_analysis?.analysis,
                    sessionId: result.chatbot_analysis?.session_id,
                    timestamp: new Date().toISOString()
                  };
                  localStorage.setItem('contractAnalysisData', JSON.stringify(contractData));
                  navigate('/chat');
                }}
              >
                {t('contract.new.askMore')}
              </Button>
            </div>
            <Button variant="ghost" fullWidth onClick={resetState} className="mt-2">
              {t('contract.new.analyzeAnother')}
            </Button>
          </Card>
        )}
    </AppLayout>
  );
}

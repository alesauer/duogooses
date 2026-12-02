import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { BookOpen, Play } from 'lucide-react';
import { useOnlineStatus } from '@/adapters/connectivity';
import { offlineStorage } from '@/adapters/storage';
import { api } from '@/api/endpoints';
import type {
  AttemptResponse,
  CompleteSessionResponse,
  LessonSession,
  StudentLessonPayload,
} from '@/api/types';
import { MathText } from '@/components/MathText';
import { ExerciseShell } from '@/components/learning-ui/ExerciseShell';
import { CompletionCelebration, LessonHeader } from '@/components/learning-ui/LessonHeader';
import { Mascot } from '@/components/learning-ui/Mascot';
import { Button } from '@/components/ui/Button';
import { Badge, Card } from '@/components/ui/Card';
import { useAuthStore } from '@/stores/authStore';
import { useOfflineStore } from '@/stores/offlineStore';

export function LessonRunnerPage() {
  const { lessonId } = useParams<{ lessonId: string }>();
  const [searchParams] = useSearchParams();
  const previewMode = searchParams.get('preview') === 'true';
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const online = useOnlineStatus();
  const user = useAuthStore((s) => s.user);
  const enqueueAttempt = useOfflineStore((s) => s.enqueueAttempt);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lesson, setLesson] = useState<StudentLessonPayload | null>(null);
  const [session, setSession] = useState<LessonSession | null>(null);
  const [offlineMode, setOfflineMode] = useState(false);

  const [stage, setStage] = useState<'intro' | 'practice' | 'complete'>('intro');
  const [activityIdx, setActivityIdx] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [attemptResult, setAttemptResult] = useState<AttemptResponse | null>(null);
  const [offlineSaved, setOfflineSaved] = useState(false);
  const [earnedXp, setEarnedXp] = useState(0);
  const [completion, setCompletion] = useState<CompleteSessionResponse | null>(null);

  const activityStartRef = useRef<number>(Date.now());

  useEffect(() => {
    if (!lessonId) return;
    let cancelled = false;

    async function load() {
      setLoading(true);
      setError(null);
      try {
        if (previewMode) {
          const data = await api.getLesson(lessonId!, true);
          if (cancelled) return;
          setLesson(data);
          setStage(data.content_html ? 'intro' : 'practice');
          return;
        }

        if (online) {
          const started = await api.startLessonSession(lessonId!);
          if (cancelled) return;
          setLesson(started.lesson);
          setSession(started.session);
          // Resume from first unanswered activity if session was interrupted (RF-044)
          const answeredSet = new Set(started.answered_activity_version_ids);
          const firstPending = started.lesson.activities.findIndex(
            (a) => a.activity_version_id && !answeredSet.has(a.activity_version_id),
          );
          if (started.resumed && firstPending > 0) {
            setActivityIdx(firstPending);
            setStage('practice');
          } else {
            setStage(started.lesson.content_html ? 'intro' : 'practice');
          }
          return;
        }

        // Offline fallback using explicitly downloaded bundle in IndexedDB
        if (user?.id) {
          const bundle = await offlineStorage.getLessonBundle(user.id, lessonId!);
          if (bundle && !cancelled) {
            setOfflineMode(true);
            setLesson(bundle.lesson);
            setStage(bundle.lesson.content_html ? 'intro' : 'practice');
            return;
          }
        }
        throw new Error('Sem conexão e esta lição não foi baixada para modo offline.');
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Não foi possível carregar a lição.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, [lessonId, online, previewMode, user?.id]);

  if (loading) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center bg-[#F7F8F5] p-6 text-center">
        <Mascot mood="thinking" size="md" />
        <p className="mt-3 text-sm font-extrabold text-slate-600">Preparando sua lição...</p>
      </div>
    );
  }

  if (error || !lesson) {
    return (
      <div className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center p-6 text-center">
        <Mascot mood="encouraging" size="md" />
        <h1 className="mt-4 text-xl font-black text-slate-900">Ops! Não conseguimos abrir a lição</h1>
        <p className="mt-2 text-sm font-semibold text-slate-600">{error}</p>
        <Button variant="brand" className="mt-5" onClick={() => navigate('/learn')}>
          Voltar para trilhas
        </Button>
      </div>
    );
  }

  const currentActivity = lesson.activities[activityIdx];

  const handleSubmitAnswer = async (answer: Record<string, unknown>) => {
    if (!currentActivity) return;
    const elapsedMs = Math.max(0, Date.now() - activityStartRef.current);

    if (previewMode) {
      setAttemptResult({
        attempt_id: '',
        activity_version_id: currentActivity.activity_version_id || '',
        idempotent_replay: false,
        is_correct: true,
        score: 1,
        feedback_message:
          'Modo pré-visualização: na versão publicada, a correção e o XP são calculados autoritativamente pelo servidor.',
        correct_answer_summary: {},
        xp_awarded: 0,
        mastery: null,
        session: null,
      });
      return;
    }

    setSubmitting(true);
    try {
      if (offlineMode || !online) {
        if (user?.id && currentActivity.activity_version_id) {
          await enqueueAttempt(user.id, {
            activity_version_id: currentActivity.activity_version_id,
            lesson_session_id: session?.id,
            submitted_answer: answer,
            response_time_ms: elapsedMs,
          });
          setOfflineSaved(true);
        }
        return;
      }

      const res = await api.submitAttempt({
        activity_version_id: currentActivity.activity_version_id!,
        lesson_session_id: session?.id,
        submitted_answer: answer,
        client_event_id: `att-${crypto.randomUUID()}`,
        response_time_ms: elapsedMs,
      });
      setAttemptResult(res);
      setEarnedXp((x) => x + res.xp_awarded);
      if (res.session) setSession(res.session);
    } catch {
      // Preserve student answer offline if network drops mid-lesson (Critical Case #10!)
      if (user?.id && currentActivity.activity_version_id) {
        await enqueueAttempt(user.id, {
          activity_version_id: currentActivity.activity_version_id,
          lesson_session_id: session?.id,
          submitted_answer: answer,
          response_time_ms: elapsedMs,
        });
        setOfflineMode(true);
        setOfflineSaved(true);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleNext = async () => {
    setAttemptResult(null);
    setOfflineSaved(false);

    if (activityIdx + 1 < lesson.activities.length) {
      setActivityIdx((i) => i + 1);
      activityStartRef.current = Date.now();
      return;
    }

    // Complete lesson session on server if online & not preview
    if (!previewMode && !offlineMode && online && session) {
      try {
        const comp = await api.completeLessonSession(session.id);
        setCompletion(comp);
        void queryClient.invalidateQueries({ queryKey: ['gamification'] });
        void queryClient.invalidateQueries({ queryKey: ['achievements'] });
        void queryClient.invalidateQueries({ queryKey: ['progress'] });
        void queryClient.invalidateQueries({ queryKey: ['mastery'] });
        void queryClient.invalidateQueries({ queryKey: ['reviews'] });
      } catch {
        // fallback gracefully
      }
    }
    setStage('complete');
  };

  if (stage === 'complete') {
    return (
      <div className="min-h-dvh bg-[#F7F8F5]">
        <CompletionCelebration
          lessonTitle={lesson.title}
          scorePct={completion?.session.score_pct ?? session?.score_pct ?? 100}
          totalXpEarned={earnedXp}
          completionBonusXp={completion?.completion_bonus_xp ?? 0}
          streakDays={completion?.gamification.streak.current ?? 0}
          offlineQueued={offlineMode}
          newlyUnlockedAchievements={completion?.newly_unlocked_achievements ?? []}
          onContinue={() => navigate(previewMode ? '/builder' : '/learn')}
        />
      </div>
    );
  }

  return (
    <div className="min-h-dvh bg-[#F7F8F5]">
      <LessonHeader
        title={lesson.title}
        currentStep={stage === 'intro' ? 0 : activityIdx + (attemptResult || offlineSaved ? 1 : 0)}
        totalSteps={Math.max(1, lesson.activities.length)}
        earnedXp={earnedXp}
        offlineMode={offlineMode}
        previewMode={previewMode}
        onExit={() => navigate(previewMode ? '/builder' : '/learn')}
      />

      {stage === 'intro' ? (
        <main className="mx-auto max-w-2xl space-y-5 px-4 py-6">
          <Card className="space-y-4 p-6">
            <div className="flex items-center gap-2">
              <Badge tone="sky">
                <BookOpen className="h-3.5 w-3.5" aria-hidden="true" /> Conceito da lição
              </Badge>
              <Badge tone="neutral">{lesson.estimated_minutes} min</Badge>
            </div>
            <h1 className="text-2xl font-black text-slate-900">{lesson.title}</h1>
            {lesson.objective && (
              <p className="rounded-2xl bg-[#58CC02]/10 px-4 py-3 text-sm font-bold text-[#2E7200]">
                Objetivo: {lesson.objective}
              </p>
            )}
            <MathText
              text={lesson.content_html}
              asHtml
              className="prose prose-slate max-w-none space-y-3 text-base font-medium leading-relaxed text-slate-800"
            />
          </Card>

          <Button
            variant="brand"
            size="lg"
            className="w-full"
            onClick={() => {
              activityStartRef.current = Date.now();
              setStage('practice');
            }}
          >
            <Play className="h-5 w-5 fill-current" aria-hidden="true" /> Começar prática (
            {lesson.activities.length} atividades)
          </Button>
        </main>
      ) : (
        currentActivity && (
          <ExerciseShell
            activity={currentActivity}
            submitting={submitting}
            result={attemptResult}
            offlineSaved={offlineSaved}
            previewMode={previewMode}
            onSubmit={handleSubmitAnswer}
            onNext={handleNext}
          />
        )
      )}
    </div>
  );
}

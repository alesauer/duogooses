import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, BookOpen, CheckCircle2, Layers, RotateCcw, Sparkles } from 'lucide-react';
import { api } from '@/api/endpoints';
import {
  DailyGoal,
  SkillMastery,
  StreakWidget,
} from '@/components/learning-ui/GamificationWidgets';
import { Mascot } from '@/components/learning-ui/Mascot';
import { Button } from '@/components/ui/Button';
import { Badge, Card } from '@/components/ui/Card';
import { ProgressBar } from '@/components/ui/ProgressBar';
import { isAuthorUser, useAuthStore } from '@/stores/authStore';

export function HomePage() {
  const user = useAuthStore((s) => s.user);
  const isAuthor = isAuthorUser(user);
  const navigate = useNavigate();

  const { data: progress } = useQuery({
    queryKey: ['progress', 'me'],
    queryFn: () => api.getMyProgress(),
  });
  const { data: gamification } = useQuery({
    queryKey: ['gamification', 'me'],
    queryFn: () => api.getMyGamification(),
  });
  const { data: mastery } = useQuery({
    queryKey: ['mastery', 'me'],
    queryFn: () => api.getMyMastery(),
  });
  const { data: dueReviews } = useQuery({
    queryKey: ['reviews', 'due'],
    queryFn: () => api.getDueReviews(),
  });

  const nextLesson = progress?.next_recommended_lesson;

  return (
    <div className="space-y-6">
      {/* Hero Next Recommended Step */}
      <Card className="border-[#58CC02]/40 bg-gradient-to-br from-[#58CC02]/12 via-white to-[#1CB0F6]/10 p-6">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-4">
            <Mascot
              size="md"
              mood={gamification?.daily_goal.completed ? 'celebrating' : 'happy'}
            />
            <div className="space-y-1.5">
              {gamification && (
                <Badge tone="brand">
                  Nível {gamification.level.current} • {gamification.level.name}
                </Badge>
              )}
              <h1 className="text-2xl font-black text-slate-900">
                {nextLesson ? 'Próximo passo recomendado' : 'Bem-vindo à sua jornada!'}
              </h1>
              {nextLesson ? (
                <p className="text-sm font-bold text-slate-600">
                  {nextLesson.subject_title} →{' '}
                  <span className="text-slate-900">{nextLesson.lesson_title}</span> (
                  {nextLesson.estimated_minutes} min)
                </p>
              ) : (
                <p className="text-sm font-semibold text-slate-600">
                  {isAuthor
                    ? 'Cadastre novas disciplinas, trilhas e atividades diretamente no Content Builder.'
                    : 'Explore o catálogo de disciplinas ou revise seus conceitos dominados.'}
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap gap-2.5">
            {nextLesson ? (
              <Button
                variant="brand"
                size="lg"
                onClick={() => navigate(`/lesson/${nextLesson.lesson_id}`)}
              >
                Continuar lição <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Button>
            ) : isAuthor ? (
              <Button variant="brand" size="lg" onClick={() => navigate('/builder')}>
                <Layers className="h-4 w-4" aria-hidden="true" /> Abrir Content Builder
              </Button>
            ) : (
              <Button variant="sky" size="lg" onClick={() => navigate('/learn')}>
                <BookOpen className="h-4 w-4" aria-hidden="true" /> Explorar disciplinas
              </Button>
            )}
          </div>
        </div>
      </Card>

      {/* Due Spaced Repetition Banner */}
      {dueReviews && dueReviews.count > 0 && (
        <Card className="flex flex-col items-start justify-between gap-3 border-[#1CB0F6]/50 bg-[#1CB0F6]/10 sm:flex-row sm:items-center">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#1CB0F6] text-white">
              <RotateCcw className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <p className="text-sm font-black text-slate-900">
                {dueReviews.count} {dueReviews.count === 1 ? 'item pronto' : 'itens prontos'} para
                Revisão Inteligente
              </p>
              <p className="text-xs font-semibold text-slate-600">
                Reforce sua retenção de longo prazo antes de esquecer o conceito.
              </p>
            </div>
          </div>
          <Button variant="sky" size="sm" onClick={() => navigate('/review')}>
            Revisar agora
          </Button>
        </Card>
      )}

      {/* Streak + Daily Goal */}
      {gamification && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <StreakWidget streak={gamification.streak} />
          <DailyGoal dailyGoal={gamification.daily_goal} />
        </div>
      )}

      {/* Missions + Subject Progress */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {gamification && gamification.missions.length > 0 && (
          <Card className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-base font-black text-slate-900">
                <Sparkles className="h-5 w-5 text-[#FFC800]" aria-hidden="true" /> Missões ativas
              </h2>
            </div>
            <div className="space-y-3">
              {gamification.missions.map((m) => (
                <div key={m.id} className="space-y-1.5 rounded-2xl border border-slate-100 bg-slate-50/70 p-3">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="flex items-center gap-1.5 font-extrabold text-slate-800">
                      {m.completed && (
                        <CheckCircle2 className="h-4 w-4 text-[#58CC02]" aria-hidden="true" />
                      )}
                      {m.title}
                    </span>
                    <Badge tone={m.completed ? 'brand' : 'gold'}>
                      {m.current_value}/{m.target_value} • +{m.xp_reward} XP
                    </Badge>
                  </div>
                  <ProgressBar
                    value={m.current_value}
                    max={m.target_value}
                    color={m.completed ? 'brand' : 'sky'}
                    className="h-2.5"
                  />
                </div>
              ))}
            </div>
          </Card>
        )}

        <SkillMastery items={mastery?.items ?? []} />
      </div>

      {/* Active Subjects Progress */}
      {progress && progress.subjects.length > 0 && (
        <Card className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-black text-slate-900">Progresso por disciplina</h2>
            <Button variant="ghost" size="sm" onClick={() => navigate('/learn')}>
              Ver trilhas
            </Button>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {progress.subjects.map((s) => (
              <button
                key={s.subject_id}
                type="button"
                onClick={() => navigate(`/learn?subject=${s.subject_id}`)}
                className="flex flex-col gap-2 rounded-2xl border-2 border-slate-200 bg-white p-4 text-left transition hover:border-[#58CC02] cursor-pointer"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-black text-slate-900">{s.title}</span>
                  <Badge tone="brand">{s.progress_pct}%</Badge>
                </div>
                <ProgressBar value={s.progress_pct} color="brand" className="h-2.5" />
                <p className="text-xs font-semibold text-slate-500">
                  {s.completed_lessons} de {s.total_lessons} lições concluídas
                </p>
              </button>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}

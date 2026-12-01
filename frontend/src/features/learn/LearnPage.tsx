import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { BookOpen, CloudDownload, CloudOff, Layers, Route } from 'lucide-react';
import { useOnlineStatus } from '@/adapters/connectivity';
import { api } from '@/api/endpoints';
import { LearningPath, LessonNode } from '@/components/learning-ui/LearningPath';
import { Mascot } from '@/components/learning-ui/Mascot';
import { Button } from '@/components/ui/Button';
import { Badge, Card } from '@/components/ui/Card';
import { isAuthorUser, useAuthStore } from '@/stores/authStore';
import { useOfflineStore } from '@/stores/offlineStore';

export function LearnPage() {
  const user = useAuthStore((s) => s.user);
  const isAuthor = isAuthorUser(user);
  const online = useOnlineStatus();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [toast, setToast] = useState<string | null>(null);

  const downloadedLessons = useOfflineStore((s) => s.downloadedLessons);
  const queuedEventsCount = useOfflineStore((s) => s.queuedEvents.length);
  const downloadLesson = useOfflineStore((s) => s.downloadLesson);
  const removeDownload = useOfflineStore((s) => s.removeDownload);
  const downloadedIds = useMemo(
    () => new Set(downloadedLessons.map((b) => b.lesson.id)),
    [downloadedLessons],
  );

  const { data: subjectsData, isLoading: loadingSubjects } = useQuery({
    queryKey: ['subjects', 'published'],
    queryFn: () => api.listSubjects(),
    enabled: online,
  });

  const subjects = useMemo(() => subjectsData?.items ?? [], [subjectsData?.items]);
  const selectedSubjectId = searchParams.get('subject') || subjects[0]?.id || '';

  useEffect(() => {
    if (!searchParams.get('subject') && subjects[0]?.id) {
      setSearchParams({ subject: subjects[0].id }, { replace: true });
    }
  }, [subjects, searchParams, setSearchParams]);

  const { data: tree, isLoading: loadingTree } = useQuery({
    queryKey: ['subjects', 'tree', selectedSubjectId],
    queryFn: () => api.getSubjectTree(selectedSubjectId),
    enabled: Boolean(selectedSubjectId) && online,
  });

  const { data: progress } = useQuery({
    queryKey: ['progress', 'me'],
    queryFn: () => api.getMyProgress(),
    enabled: online,
  });

  const selectedTrailId = searchParams.get('trail') || '';

  const { data: trailsData } = useQuery({
    queryKey: ['trails', 'published', selectedSubjectId],
    queryFn: () => api.listStudentTrails(selectedSubjectId),
    enabled: Boolean(selectedSubjectId) && online,
  });

  const { data: activeTrailDetail, isLoading: loadingTrail } = useQuery({
    queryKey: ['trails', 'detail', selectedTrailId],
    queryFn: () => api.getStudentTrail(selectedTrailId),
    enabled: Boolean(selectedTrailId) && online,
  });

  const publishedTrails = useMemo(() => trailsData?.items ?? [], [trailsData?.items]);

  const handleToggleDownload = async (lessonId: string, currentlyDownloaded: boolean) => {
    if (!user?.id) return;
    if (currentlyDownloaded) {
      await removeDownload(user.id, lessonId);
      setToast('Cópia offline removida deste dispositivo.');
    } else {
      await downloadLesson(user.id, lessonId);
      setToast('Lição baixada com segurança para estudo offline!');
    }
    setTimeout(() => setToast(null), 3000);
  };

  if (!online) {
    return (
      <div className="space-y-5">
        <Card className="border-amber-300 bg-amber-50/80">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div className="flex items-center gap-3">
              <CloudOff className="h-6 w-6 shrink-0 text-amber-700" aria-hidden="true" />
              <div>
                <h1 className="text-lg font-black text-slate-900">Modo Offline Ativo</h1>
                <p className="text-xs font-semibold text-slate-700">
                  Você pode executar suas lições baixadas abaixo. Suas respostas ficarão na fila
                  para validação autoritativa no servidor assim que reconectar.
                </p>
              </div>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => navigate('/learn/downloads')}
              className="w-full shrink-0 sm:w-auto"
            >
              <CloudDownload className="h-4 w-4" aria-hidden="true" /> Gerenciar downloads
            </Button>
          </div>
        </Card>

        {downloadedLessons.length === 0 ? (
          <Card className="py-10 text-center">
            <Mascot mood="thinking" size="md" className="mx-auto" />
            <p className="mt-3 text-base font-black text-slate-800">
              Nenhuma lição baixada ainda.
            </p>
            <p className="mt-1 text-xs font-semibold text-slate-500">
              Quando estiver online, toque no ícone de nuvem em qualquer lição para baixá-la.
            </p>
          </Card>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {downloadedLessons.map((bundle) => (
              <Card key={bundle.lesson.id} className="flex flex-col justify-between gap-3">
                <div>
                  <Badge tone="brand">{bundle.subject_title}</Badge>
                  <h2 className="mt-2 text-base font-black text-slate-900">{bundle.lesson.title}</h2>
                  <p className="mt-1 text-xs font-semibold text-slate-500">
                    {bundle.lesson.activities.length} atividades • Baixada em{' '}
                    {new Date(bundle.downloaded_at).toLocaleDateString('pt-BR')}
                  </p>
                </div>
                <Button
                  variant="brand"
                  size="sm"
                  onClick={() => navigate(`/lesson/${bundle.lesson.id}`)}
                >
                  Estudar offline
                </Button>
              </Card>
            ))}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-black text-slate-900">Trilhas de Estudo</h1>
          <p className="text-sm font-semibold text-slate-500">
            Escolha uma disciplina publicada e avance lição por lição.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => navigate('/learn/downloads')}
            className="w-full sm:w-auto"
          >
            <CloudDownload className="h-4 w-4 text-[#1CB0F6]" aria-hidden="true" />
            Conteúdos baixados ({downloadedLessons.length})
            {queuedEventsCount > 0 && (
              <Badge tone="sky" className="ml-1">
                {queuedEventsCount} pendente{queuedEventsCount > 1 ? 's' : ''}
              </Badge>
            )}
          </Button>
          {isAuthor && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate('/builder')}
              className="w-full sm:w-auto"
            >
              <Layers className="h-4 w-4" aria-hidden="true" /> Gerenciar no Builder
            </Button>
          )}
        </div>
      </div>

      {toast && (
        <div
          role="status"
          className="rounded-2xl border-2 border-[#58CC02] bg-[#58CC02]/15 px-4 py-2.5 text-sm font-extrabold text-[#2E7200]"
        >
          {toast}
        </div>
      )}

      {loadingSubjects ? (
        <Card className="py-12 text-center text-sm font-bold text-slate-500">
          Carregando disciplinas...
        </Card>
      ) : subjects.length === 0 ? (
        <Card className="space-y-4 py-12 text-center">
          <Mascot mood="happy" size="lg" className="mx-auto" />
          <div className="space-y-1">
            <h2 className="text-xl font-black text-slate-900">Nenhuma disciplina publicada ainda</h2>
            <p className="mx-auto max-w-md text-sm font-semibold text-slate-600">
              Esta plataforma é genérica e inicia limpa.{' '}
              {isAuthor
                ? 'Use o Content Builder para cadastrar cursos, disciplinas, trilhas e lições sem alterar código.'
                : 'Aguarde seu professor ou administrador publicar a primeira disciplina.'}
            </p>
          </div>
          {isAuthor && (
            <Button variant="brand" onClick={() => navigate('/builder')}>
              <Layers className="h-4 w-4" aria-hidden="true" /> Criar primeira disciplina
            </Button>
          )}
        </Card>
      ) : (
        <>
          {/* Subject selector pills */}
          <div className="flex gap-2.5 overflow-x-auto pb-1">
            {subjects.map((subj) => {
              const active = subj.id === selectedSubjectId;
              return (
                <button
                  key={subj.id}
                  type="button"
                  onClick={() => setSearchParams({ subject: subj.id })}
                  className={`flex min-h-11 shrink-0 items-center gap-2 rounded-2xl border-2 px-4 py-2 text-sm font-extrabold transition cursor-pointer ${
                    active
                      ? 'border-[#58CC02] bg-[#58CC02]/15 text-[#2E7200]'
                      : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                  }`}
                >
                  <BookOpen className="h-4 w-4" aria-hidden="true" />
                  <span>{subj.title}</span>
                  {subj.code && <Badge tone="neutral">{subj.code}</Badge>}
                </button>
              );
            })}
          </div>

          {/* Independent Trails pills (optional curated paths) */}
          {publishedTrails.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200 bg-white p-2.5">
              <span className="inline-flex items-center gap-1.5 px-2 text-xs font-extrabold text-slate-500">
                <Route className="h-3.5 w-3.5 text-[#58CC02]" /> Percurso:
              </span>
              <button
                type="button"
                onClick={() => setSearchParams({ subject: selectedSubjectId })}
                className={`rounded-xl px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                  !selectedTrailId
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                Disciplina completa
              </button>
              {publishedTrails.map((t) => {
                const active = t.id === selectedTrailId;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setSearchParams({ subject: selectedSubjectId, trail: t.id })}
                    className={`rounded-xl px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                      active
                        ? 'bg-[#58CC02] text-white'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    {t.title}
                  </button>
                );
              })}
            </div>
          )}

          {selectedTrailId ? (
            loadingTrail || !activeTrailDetail ? (
              <Card className="py-10 text-center text-sm font-bold text-slate-500">
                Carregando trilha de aprendizagem...
              </Card>
            ) : (
              <div className="space-y-6">
                <div
                  className="rounded-3xl p-5 text-white shadow-[0_4px_0_rgba(15,23,42,0.18)]"
                  style={{ backgroundColor: tree?.accent_color || '#58CC02' }}
                >
                  <p className="text-xs font-extrabold uppercase tracking-wider text-white/85">
                    Trilha de Aprendizagem
                  </p>
                  <h2 className="mt-0.5 text-xl font-black">{activeTrailDetail.title}</h2>
                  {activeTrailDetail.description && (
                    <p className="mt-1 text-sm font-semibold text-white/90">
                      {activeTrailDetail.description}
                    </p>
                  )}
                </div>

                {activeTrailDetail.items.length === 0 ? (
                  <Card className="py-10 text-center text-sm font-bold text-slate-500">
                    Esta trilha ainda não possui lições publicadas.
                  </Card>
                ) : (
                  <div className="space-y-6">
                    {activeTrailDetail.items.map((item) => {
                      if (item.item_type === 'module' && item.module) {
                        return (
                          <div key={item.id} className="space-y-4">
                            <div className="flex items-center gap-3">
                              <div className="h-0.5 flex-1 bg-slate-200" />
                              <Badge tone="neutral" className="px-3 py-1 text-xs">
                                {item.module.title}
                              </Badge>
                              <div className="h-0.5 flex-1 bg-slate-200" />
                            </div>
                            <div className="flex flex-col items-center gap-6 py-2">
                              {item.module.lessons.map((ls) => (
                                <LessonNode
                                  key={ls.id}
                                  lesson={ls}
                                  status={progress?.lessons?.[ls.id]?.status ?? 'not_started'}
                                  isRecommended={
                                    progress?.next_recommended_lesson?.lesson_id === ls.id
                                  }
                                  offsetClass="translate-x-0"
                                  isDownloaded={downloadedIds.has(ls.id)}
                                  onStart={(lid) => navigate(`/lesson/${lid}`)}
                                  onToggleDownload={handleToggleDownload}
                                />
                              ))}
                            </div>
                          </div>
                        );
                      }
                      if (item.item_type === 'lesson' && item.lesson) {
                        const ls = item.lesson;
                        return (
                          <div key={item.id} className="flex flex-col items-center py-2">
                            <LessonNode
                              lesson={ls}
                              status={progress?.lessons?.[ls.id]?.status ?? 'not_started'}
                              isRecommended={progress?.next_recommended_lesson?.lesson_id === ls.id}
                              offsetClass="translate-x-0"
                              isDownloaded={downloadedIds.has(ls.id)}
                              onStart={(lid) => navigate(`/lesson/${lid}`)}
                              onToggleDownload={handleToggleDownload}
                            />
                          </div>
                        );
                      }
                      return null;
                    })}
                  </div>
                )}
              </div>
            )
          ) : loadingTree || !tree ? (
            <Card className="py-10 text-center text-sm font-bold text-slate-500">
              Montando sua trilha...
            </Card>
          ) : (
            <LearningPath
              tree={tree}
              progressMap={progress?.lessons ?? {}}
              recommendedLessonId={progress?.next_recommended_lesson?.lesson_id}
              downloadedIds={downloadedIds}
              onStartLesson={(lid) => navigate(`/lesson/${lid}`)}
              onToggleDownload={handleToggleDownload}
            />
          )}
        </>
      )}
    </div>
  );
}

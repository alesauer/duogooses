import { useEffect, useState } from 'react';
import { ArrowRight, Calendar, Clock, Route } from 'lucide-react';
import { api } from '@/api/endpoints';
import { Badge, Card } from '@/components/ui/Card';
import type { StudioTrailSummary } from './studioTypes';

interface SubjectTrailsInfoViewProps {
  subjectId: string;
  subjectTitle: string;
  courseName?: string | null;
  onGoToCourseTrails?: () => void;
}

const STATUS_BADGE: Record<string, { label: string; tone: 'brand' | 'neutral' | 'coral' }> = {
  published: { label: 'Publicada', tone: 'brand' },
  draft: { label: 'Rascunho', tone: 'neutral' },
  archived: { label: 'Arquivada', tone: 'coral' },
};

export function SubjectTrailsInfoView({
  subjectId,
  subjectTitle,
  courseName,
  onGoToCourseTrails,
}: SubjectTrailsInfoViewProps) {
  const [trails, setTrails] = useState<StudioTrailSummary[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    void api
      .builderGetSubjectReferencedTrails(subjectId)
      .then((res) => setTrails(res.items))
      .catch(() => setTrails([]))
      .finally(() => setLoading(false));
  }, [subjectId]);

  return (
    <div className="flex min-h-0 w-full flex-1 flex-col overflow-y-auto bg-[#F7F8F5]">
      <div className="w-full space-y-5 px-4 py-6 sm:px-8 lg:px-10">
        <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <Route className="h-5 w-5 text-[#58CC02]" />
              <h2 className="text-base font-black text-slate-900">
                Trilhas que utilizam conteúdos de {subjectTitle}
              </h2>
            </div>
            <p className="mt-1 text-xs font-medium text-slate-500">
              Visualização informativa. As trilhas são administradas no nível do curso
              {courseName ? ` (${courseName})` : ''} para poderem combinar módulos e lições de
              várias disciplinas sem duplicar conteúdo.
            </p>
          </div>

          {onGoToCourseTrails && (
            <button
              type="button"
              onClick={onGoToCourseTrails}
              className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl bg-[#58CC02] px-4 text-xs font-extrabold text-white shadow-xs hover:bg-[#4cb402] cursor-pointer"
            >
              Administrar trilhas no curso
              <ArrowRight className="h-4 w-4" />
            </button>
          )}
        </div>

        {loading ? (
          <div className="h-40 animate-pulse rounded-2xl bg-slate-200" />
        ) : trails.length === 0 ? (
          <Card className="flex flex-col items-center justify-center py-14 text-center">
            <Route className="h-9 w-9 text-slate-300" />
            <h3 className="mt-3 text-sm font-black text-slate-900">
              Nenhuma trilha referencia esta disciplina ainda
            </h3>
            <p className="mt-1 max-w-md text-xs text-slate-500">
              Acesse a aba &quot;Trilhas de Aprendizagem&quot; no gerenciamento do curso para montar
              percursos utilizando módulos e lições desta disciplina.
            </p>
            {onGoToCourseTrails && (
              <button
                type="button"
                onClick={onGoToCourseTrails}
                className="mt-4 inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Ir para Trilhas do Curso <ArrowRight className="h-3.5 w-3.5" />
              </button>
            )}
          </Card>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {trails.map((t) => {
              const st = STATUS_BADGE[t.status] ?? STATUS_BADGE.draft;
              return (
                <Card key={t.id} className="flex flex-col justify-between space-y-3">
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-sm font-extrabold text-slate-900">{t.title}</h3>
                      <Badge tone={st.tone}>{st.label}</Badge>
                    </div>
                    {t.description && (
                      <p className="mt-1.5 line-clamp-2 text-xs text-slate-500">{t.description}</p>
                    )}
                    {t.objective && (
                      <p className="mt-2 rounded-xl bg-slate-50 px-3 py-2 text-[11px] font-medium text-slate-600">
                        <strong>Objetivo:</strong> {t.objective}
                      </p>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-[11px] font-semibold text-slate-500">
                    <span>
                      {t.subject_count ?? 1} disc. • {t.module_count ?? 0} mód. •{' '}
                      {t.lesson_count ?? 0} liç.
                    </span>
                    <span className="inline-flex items-center gap-2 text-slate-400">
                      <span className="inline-flex items-center gap-0.5">
                        <Clock className="h-3 w-3" /> {t.estimated_minutes ?? 0}m
                      </span>
                      {t.updated_at && (
                        <span className="inline-flex items-center gap-0.5">
                          <Calendar className="h-3 w-3" />
                          {new Date(t.updated_at).toLocaleDateString('pt-BR')}
                        </span>
                      )}
                    </span>
                  </div>
                </Card>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

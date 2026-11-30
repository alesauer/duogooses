import { Check, CloudDownload, CloudOff, Play, Sparkles, Star } from 'lucide-react';
import type { ProgressOverview, StudentLessonNode, SubjectTree, TreeModule } from '@/api/types';
import { Badge } from '@/components/ui/Card';
import { Mascot } from './Mascot';
import { ModuleVisual, hasModuleVisual } from './ModuleVisual';

interface LessonNodeProps {
  lesson: StudentLessonNode;
  status: 'not_started' | 'in_progress' | 'completed';
  isRecommended: boolean;
  offsetClass: string;
  isDownloaded: boolean;
  onStart: (lessonId: string) => void;
  onToggleDownload: (lessonId: string, downloaded: boolean) => void;
}

export function LessonNode({
  lesson,
  status,
  isRecommended,
  offsetClass,
  isDownloaded,
  onStart,
  onToggleDownload,
}: LessonNodeProps) {
  const ringStyle =
    status === 'completed'
      ? 'bg-[#FFC800] text-slate-900 shadow-[0_6px_0_#D9A700] border-[#FFE066]'
      : isRecommended || status === 'in_progress'
        ? 'bg-[#58CC02] text-white shadow-[0_6px_0_#46A302] border-[#89E219]'
        : 'bg-[#1CB0F6] text-white shadow-[0_6px_0_#148BC4] border-[#5AC8FA]';

  return (
    <div className={`flex flex-col items-center ${offsetClass}`}>
      <div className="relative">
        {isRecommended && (
          <span className="absolute -top-8 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-xl border-2 border-[#58CC02] bg-white px-2.5 py-0.5 text-[11px] font-black uppercase tracking-wide text-[#3B8B00] shadow-xs">
            Começar
          </span>
        )}
        <button
          type="button"
          onClick={() => onStart(lesson.id)}
          aria-label={`Iniciar lição ${lesson.title}`}
          className={`btn-tactile flex h-20 w-20 items-center justify-center rounded-full border-4 transition cursor-pointer ${ringStyle}`}
        >
          {status === 'completed' ? (
            <Check className="h-9 w-9 stroke-[3]" aria-hidden="true" />
          ) : isRecommended ? (
            <Star className="h-9 w-9 fill-current" aria-hidden="true" />
          ) : (
            <Play className="h-8 w-8 fill-current pl-1" aria-hidden="true" />
          )}
        </button>
        <button
          type="button"
          onClick={() => onToggleDownload(lesson.id, isDownloaded)}
          title={isDownloaded ? 'Remover cópia offline' : 'Baixar lição para uso offline'}
          aria-label={isDownloaded ? `Remover offline: ${lesson.title}` : `Baixar offline: ${lesson.title}`}
          className={`absolute -right-2 -bottom-1 flex h-8 w-8 items-center justify-center rounded-full border-2 shadow-xs transition cursor-pointer ${
            isDownloaded
              ? 'border-[#58CC02] bg-white text-[#46A302]'
              : 'border-slate-200 bg-white text-slate-500 hover:border-[#1CB0F6] hover:text-[#1CB0F6]'
          }`}
        >
          {isDownloaded ? (
            <CloudOff className="h-4 w-4" aria-hidden="true" />
          ) : (
            <CloudDownload className="h-4 w-4" aria-hidden="true" />
          )}
        </button>
      </div>
      <div className="mt-2.5 max-w-[200px] text-center">
        <p className="text-sm font-black leading-tight text-slate-900">{lesson.title}</p>
        <p className="mt-0.5 text-xs font-semibold text-slate-500">
          {lesson.estimated_minutes} min • {lesson.activity_count ?? 0} ativ.
        </p>
      </div>
    </div>
  );
}

interface LearningPathProps {
  tree: SubjectTree<StudentLessonNode>;
  progressMap: ProgressOverview['lessons'];
  recommendedLessonId?: string | null;
  downloadedIds: Set<string>;
  onStartLesson: (lessonId: string) => void;
  onToggleDownload: (lessonId: string, downloaded: boolean) => void;
}

const WINDING_OFFSETS = [
  'translate-x-0',
  'translate-x-4 sm:translate-x-10',
  'translate-x-6 sm:translate-x-14',
  'translate-x-3 sm:translate-x-8',
  'translate-x-0',
  '-translate-x-4 sm:-translate-x-10',
  '-translate-x-6 sm:-translate-x-14',
  '-translate-x-3 sm:-translate-x-8',
];

export function LearningPath({
  tree,
  progressMap,
  recommendedLessonId,
  downloadedIds,
  onStartLesson,
  onToggleDownload,
}: LearningPathProps) {
  let globalNodeIdx = 0;
  const rootModules = tree.modules ?? [];

  if (tree.units.length === 0 && rootModules.length === 0) {
    return (
      <div className="rounded-3xl border-2 border-dashed border-slate-300 bg-white p-8 text-center">
        <Mascot mood="thinking" size="md" className="mx-auto" />
        <p className="mt-3 text-base font-black text-slate-800">
          Esta disciplina ainda não tem lições publicadas.
        </p>
      </div>
    );
  }

  let moduleVisualIdx = 0;

  const renderModule = (mod: TreeModule<StudentLessonNode>) => {
    const showVisual = hasModuleVisual(mod);
    const side: 'right' | 'left' = moduleVisualIdx % 2 === 0 ? 'right' : 'left';
    moduleVisualIdx += 1;

    return (
      <div key={mod.id} className="space-y-6">
        <div className="flex items-center gap-3">
          <div className="h-0.5 flex-1 bg-slate-200" />
          <Badge tone="neutral" className="inline-flex items-center gap-1.5 px-3 py-1 text-xs">
            {mod.emoji && !mod.illustration_key && !mod.image_url && (
              <span aria-hidden="true">{mod.emoji}</span>
            )}
            <span>{mod.title}</span>
          </Badge>
          <div className="h-0.5 flex-1 bg-slate-200" />
        </div>

        {/* Duolingo-style winding lesson path with module visual ALWAYS beside lessons (mobile-first!) */}
        {showVisual ? (
          <div
            className={`mx-auto grid max-w-xl items-center gap-2 py-2 sm:gap-4 ${
              side === 'right'
                ? 'grid-cols-[minmax(0,1fr)_88px] sm:grid-cols-[minmax(0,1fr)_124px]'
                : 'grid-cols-[88px_minmax(0,1fr)] sm:grid-cols-[124px_minmax(0,1fr)]'
            }`}
          >
            {side === 'left' && (
              <div className="flex justify-center self-center">
                <ModuleVisual
                  emoji={mod.emoji}
                  illustrationKey={mod.illustration_key}
                  imageUrl={mod.image_url}
                  title={mod.title}
                  size="lg"
                />
              </div>
            )}

            <div className="flex flex-col items-center gap-7 sm:gap-8">
              {mod.lessons.map((lesson) => {
                const offset = WINDING_OFFSETS[globalNodeIdx % WINDING_OFFSETS.length];
                globalNodeIdx += 1;
                const pr = progressMap[lesson.id];
                const status = pr?.status ?? 'not_started';
                return (
                  <LessonNode
                    key={lesson.id}
                    lesson={lesson}
                    status={status}
                    isRecommended={recommendedLessonId === lesson.id}
                    offsetClass={offset}
                    isDownloaded={downloadedIds.has(lesson.id)}
                    onStart={onStartLesson}
                    onToggleDownload={onToggleDownload}
                  />
                );
              })}
            </div>

            {side === 'right' && (
              <div className="flex justify-center self-center">
                <ModuleVisual
                  emoji={mod.emoji}
                  illustrationKey={mod.illustration_key}
                  imageUrl={mod.image_url}
                  title={mod.title}
                  size="lg"
                />
              </div>
            )}
          </div>
        ) : (
          <div className="relative mx-auto flex max-w-xl flex-col items-center gap-7 py-2 sm:gap-8">
            {mod.lessons.map((lesson) => {
              const offset = WINDING_OFFSETS[globalNodeIdx % WINDING_OFFSETS.length];
              globalNodeIdx += 1;
              const pr = progressMap[lesson.id];
              const status = pr?.status ?? 'not_started';
              return (
                <LessonNode
                  key={lesson.id}
                  lesson={lesson}
                  status={status}
                  isRecommended={recommendedLessonId === lesson.id}
                  offsetClass={offset}
                  isDownloaded={downloadedIds.has(lesson.id)}
                  onStart={onStartLesson}
                  onToggleDownload={onToggleDownload}
                />
              );
            })}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-8">
      {tree.units.map((unit, uIdx) => {
        const unitModules =
          unit.modules && unit.modules.length > 0
            ? unit.modules
            : unit.learning_paths.flatMap((lp) => lp.modules);
        if (unitModules.length === 0) return null;
        return (
          <section key={unit.id} className="space-y-6">
            <div
              className="rounded-3xl p-5 text-white shadow-[0_4px_0_rgba(15,23,42,0.18)]"
              style={{ backgroundColor: tree.accent_color || '#58CC02' }}
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-extrabold uppercase tracking-wider text-white/85">
                    Unidade {uIdx + 1}
                  </p>
                  <h2 className="mt-0.5 text-xl font-black">{unit.title}</h2>
                  {unit.description && (
                    <p className="mt-1 text-sm font-semibold text-white/90">{unit.description}</p>
                  )}
                </div>
                <Sparkles className="h-6 w-6 shrink-0 text-white/90" aria-hidden="true" />
              </div>
            </div>

            <div className="space-y-5">{unitModules.map(renderModule)}</div>
          </section>
        );
      })}

      {/* Direct root modules (created without an optional Unit) */}
      {rootModules.length > 0 && (
        <section className="space-y-6">
          {tree.units.length === 0 && (
            <div
              className="rounded-3xl p-5 text-white shadow-[0_4px_0_rgba(15,23,42,0.18)]"
              style={{ backgroundColor: tree.accent_color || '#58CC02' }}
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-extrabold uppercase tracking-wider text-white/85">
                    Disciplina
                  </p>
                  <h2 className="mt-0.5 text-xl font-black">{tree.title}</h2>
                  {tree.description && (
                    <p className="mt-1 text-sm font-semibold text-white/90">{tree.description}</p>
                  )}
                </div>
                <Sparkles className="h-6 w-6 shrink-0 text-white/90" aria-hidden="true" />
              </div>
            </div>
          )}
          <div className="space-y-5">{rootModules.map(renderModule)}</div>
        </section>
      )}
    </div>
  );
}

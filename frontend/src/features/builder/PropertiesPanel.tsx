import { PanelRightClose, Sparkles, SlidersHorizontal } from 'lucide-react';
import type { DifficultyLevel } from '@/api/types';
import { Badge } from '@/components/ui/Card';
import { Input, Textarea } from '@/components/ui/Input';
import type { LessonDraft } from './LessonEditorPane';
import type {
  LessonAvailability,
  SelectedNode,
  StudioLessonDetail,
  StudioSubjectTree,
} from './studioTypes';

interface PropertiesPanelProps {
  tree: StudioSubjectTree | null;
  selected: SelectedNode | null;
  lesson: StudioLessonDetail | null;
  draft: LessonDraft | null;
  onDraftChange: (patch: Partial<LessonDraft>) => void;
  onRenameContainer: (
    kind: 'subject' | 'unit' | 'learning_path' | 'module',
    id: string,
    title: string,
    description: string,
  ) => Promise<void>;
  onClose: () => void;
}

export function PropertiesPanel({
  tree,
  selected,
  lesson,
  draft,
  onDraftChange,
  onRenameContainer,
  onClose,
}: PropertiesPanelProps) {
  if (!tree || !selected) {
    return (
      <div className="flex h-full flex-col items-center justify-center p-6 text-center text-xs font-semibold text-slate-400">
        Selecione um item na árvore para ver suas propriedades.
      </div>
    );
  }

  let containerItem: {
    kind: 'subject' | 'unit' | 'learning_path' | 'module';
    id: string;
    title: string;
    description: string;
    status: string;
  } | null = null;

  if (selected.kind === 'subject') {
    containerItem = {
      kind: 'subject',
      id: tree.id,
      title: tree.title,
      description: tree.description,
      status: tree.status,
    };
  } else if (selected.kind === 'unit') {
    const u = tree.units.find((x) => x.id === selected.id);
    if (u) {
      containerItem = {
        kind: 'unit',
        id: u.id,
        title: u.title,
        description: u.description,
        status: u.status,
      };
    }
  } else if (selected.kind === 'learning_path') {
    for (const u of tree.units) {
      const p = u.learning_paths.find((x) => x.id === selected.id);
      if (p) {
        containerItem = {
          kind: 'learning_path',
          id: p.id,
          title: p.title,
          description: p.description,
          status: p.status,
        };
      }
    }
  } else if (selected.kind === 'module') {
    for (const u of tree.units) {
      for (const p of u.learning_paths) {
        const m = p.modules.find((x) => x.id === selected.id);
        if (m) {
          containerItem = {
            kind: 'module',
            id: m.id,
            title: m.title,
            description: m.description,
            status: m.status,
          };
        }
      }
    }
  }

  return (
    <div className="flex h-full flex-col bg-white">
      <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
        <span className="flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-slate-600">
          <SlidersHorizontal className="h-3.5 w-3.5 text-[#58CC02]" /> Propriedades
        </span>
        <button
          type="button"
          onClick={onClose}
          aria-label="Recolher painel de propriedades"
          className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
        >
          <PanelRightClose className="h-4 w-4" />
        </button>
      </div>

      <div className="flex-1 space-y-4 overflow-y-auto p-4">
        {selected.kind === 'lesson' && lesson && draft ? (
          <>
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-extrabold uppercase text-slate-400">Lição</span>
              <Badge tone={lesson.status === 'published' ? 'brand' : 'neutral'}>
                {lesson.status}
              </Badge>
            </div>

            <label className="block space-y-1">
              <span className="text-xs font-extrabold text-slate-600">Nome</span>
              <Input
                value={draft.title}
                onChange={(e) => onDraftChange({ title: e.target.value })}
              />
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-extrabold text-slate-600">Descrição</span>
              <Textarea
                rows={2}
                value={draft.summary}
                onChange={(e) => onDraftChange({ summary: e.target.value })}
              />
            </label>

            <div className="grid grid-cols-2 gap-2.5">
              <label className="space-y-1">
                <span className="text-xs font-extrabold text-slate-600">Tempo (min)</span>
                <Input
                  type="number"
                  min={1}
                  max={180}
                  value={draft.estimated_minutes}
                  onChange={(e) =>
                    onDraftChange({ estimated_minutes: Number(e.target.value) || 5 })
                  }
                />
              </label>

              <label className="space-y-1">
                <span className="text-xs font-extrabold text-slate-600">XP</span>
                <Input
                  type="number"
                  min={0}
                  max={500}
                  placeholder="25"
                  value={draft.xp_reward ?? ''}
                  onChange={(e) =>
                    onDraftChange({
                      xp_reward: e.target.value.trim() === '' ? null : Number(e.target.value),
                    })
                  }
                />
              </label>
            </div>

            <label className="block space-y-1">
              <span className="text-xs font-extrabold text-slate-600">Dificuldade</span>
              <select
                value={draft.difficulty}
                onChange={(e) =>
                  onDraftChange({ difficulty: e.target.value as DifficultyLevel })
                }
                className="min-h-10 w-full rounded-2xl border-2 border-slate-200 bg-slate-50 px-3 text-xs font-bold"
              >
                <option value="easy">Fácil</option>
                <option value="medium">Média</option>
                <option value="hard">Difícil</option>
              </select>
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-extrabold text-slate-600">Disponibilidade</span>
              <select
                value={draft.availability}
                onChange={(e) =>
                  onDraftChange({ availability: e.target.value as LessonAvailability })
                }
                className="min-h-10 w-full rounded-2xl border-2 border-slate-200 bg-slate-50 px-3 text-xs font-bold"
              >
                <option value="available">Disponível</option>
                <option value="scheduled">Agendada</option>
                <option value="hidden">Oculta</option>
              </select>
            </label>

            <div className="space-y-1.5 border-t border-slate-100 pt-3">
              <span className="flex items-center gap-1 text-xs font-extrabold text-slate-600">
                <Sparkles className="h-3.5 w-3.5 text-[#58CC02]" /> Competências (
                {draft.competency_ids.length})
              </span>
              <p className="text-[11px] font-semibold text-slate-400">
                Pré-requisitos: {draft.prerequisite_ids.length} • Atividades:{' '}
                {lesson.activities.length}
              </p>
            </div>
          </>
        ) : containerItem ? (
          <ContainerPropsForm item={containerItem} onSave={onRenameContainer} />
        ) : null}
      </div>
    </div>
  );
}

function ContainerPropsForm({
  item,
  onSave,
}: {
  item: {
    kind: 'subject' | 'unit' | 'learning_path' | 'module';
    id: string;
    title: string;
    description: string;
    status: string;
  };
  onSave: (
    kind: 'subject' | 'unit' | 'learning_path' | 'module',
    id: string,
    title: string,
    description: string,
  ) => Promise<void>;
}) {
  const labelMap = {
    subject: 'Disciplina',
    unit: 'Unidade',
    learning_path: 'Trilha',
    module: 'Módulo',
  };
  return (
    <form
      key={item.id}
      onSubmit={async (e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        await onSave(
          item.kind,
          item.id,
          String(fd.get('title') || item.title),
          String(fd.get('description') || ''),
        );
      }}
      className="space-y-3"
    >
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-extrabold uppercase text-slate-400">
          {labelMap[item.kind]}
        </span>
        <Badge tone={item.status === 'published' ? 'brand' : 'neutral'}>{item.status}</Badge>
      </div>
      <label className="block space-y-1">
        <span className="text-xs font-extrabold text-slate-600">Nome</span>
        <Input name="title" defaultValue={item.title} required />
      </label>
      <label className="block space-y-1">
        <span className="text-xs font-extrabold text-slate-600">Descrição</span>
        <Textarea name="description" rows={3} defaultValue={item.description} />
      </label>
      <button
        type="submit"
        className="min-h-9 w-full rounded-xl bg-[#58CC02] px-3 text-xs font-extrabold text-white hover:bg-[#46A302] cursor-pointer"
      >
        Atualizar {labelMap[item.kind].toLowerCase()}
      </button>
    </form>
  );
}

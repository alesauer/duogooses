import { useMemo, useState } from 'react';
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  ArrowDown,
  ArrowUp,
  Check,
  GripVertical,
  Link2,
  RotateCw,
  X,
} from 'lucide-react';
import type { BlankSpec, ChoiceOption, PairItem } from '@/api/types';
import { MathText } from '@/components/MathText';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';

export interface ExerciseInputProps {
  payload: Record<string, unknown>;
  value: Record<string, unknown> | null;
  disabled: boolean;
  onChange: (answer: Record<string, unknown>) => void;
}

/* 1. Multiple Choice (QuizCard) */
export function QuizCard({ payload, value, disabled, onChange }: ExerciseInputProps) {
  const options = (payload.options as ChoiceOption[]) || [];
  const multiSelect = Boolean(payload.multi_select);
  const selectedIds = (value?.selected_option_ids as string[]) || [];

  const toggle = (id: string) => {
    if (disabled) return;
    if (multiSelect) {
      const next = selectedIds.includes(id)
        ? selectedIds.filter((x) => x !== id)
        : [...selectedIds, id];
      onChange({ selected_option_ids: next });
    } else {
      onChange({ selected_option_ids: [id] });
    }
  };

  return (
    <div className="space-y-3" role={multiSelect ? 'group' : 'radiogroup'}>
      {options.map((opt, idx) => {
        const active = selectedIds.includes(opt.id);
        return (
          <button
            key={opt.id}
            type="button"
            disabled={disabled}
            onClick={() => toggle(opt.id)}
            aria-pressed={active}
            className={`btn-tactile flex min-h-14 w-full items-center gap-3.5 rounded-2xl border-2 px-4 py-3 text-left transition cursor-pointer ${
              active
                ? 'border-[#1CB0F6] bg-[#1CB0F6]/12 shadow-[0_3px_0_#1CB0F6]'
                : 'border-slate-200 bg-white shadow-[0_3px_0_#E2E8F0] hover:border-slate-300'
            }`}
          >
            <span
              className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border-2 text-xs font-black ${
                active
                  ? 'border-[#1CB0F6] bg-[#1CB0F6] text-white'
                  : 'border-slate-200 bg-slate-50 text-slate-600'
              }`}
            >
              {idx + 1}
            </span>
            <MathText text={opt.text} className="text-sm font-bold text-slate-800" />
          </button>
        );
      })}
    </div>
  );
}

/* 2. True / False */
export function TrueFalse({ payload, value, disabled, onChange }: ExerciseInputProps) {
  const statement = String(payload.statement || '');
  const current = typeof value?.value === 'boolean' ? value.value : null;

  return (
    <div className="space-y-4">
      <div className="rounded-3xl border-2 border-slate-200 bg-slate-50 p-5">
        <MathText text={statement} className="text-base font-bold text-slate-900" />
      </div>
      <div className="grid grid-cols-2 gap-3">
        {[
          { label: 'Verdadeiro', val: true, icon: Check },
          { label: 'Falso', val: false, icon: X },
        ].map((item) => {
          const Icon = item.icon;
          const active = current === item.val;
          return (
            <button
              key={item.label}
              type="button"
              disabled={disabled}
              aria-pressed={active}
              onClick={() => onChange({ value: item.val })}
              className={`btn-tactile flex min-h-16 flex-col items-center justify-center gap-1 rounded-2xl border-2 p-4 text-sm font-black transition cursor-pointer ${
                active
                  ? 'border-[#1CB0F6] bg-[#1CB0F6]/15 text-[#0C6E9E] shadow-[0_4px_0_#1CB0F6]'
                  : 'border-slate-200 bg-white text-slate-700 shadow-[0_4px_0_#E2E8F0] hover:border-slate-300'
              }`}
            >
              <Icon className="h-5 w-5" aria-hidden="true" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/* 3. MatchingExercise — accessible tap/click pairing (no hover required!) */
export function MatchingExercise({ payload, value, disabled, onChange }: ExerciseInputProps) {
  const leftItems = (payload.left_items as PairItem[]) || [];
  const rightItems = (payload.right_items as PairItem[]) || [];
  const pairs = (value?.pairs as Record<string, string>) || {};
  const [selectedLeft, setSelectedLeft] = useState<string | null>(leftItems[0]?.id ?? null);

  const pairColors = [
    'border-[#1CB0F6] bg-[#1CB0F6]/12 text-[#0C6E9E]',
    'border-[#58CC02] bg-[#58CC02]/12 text-[#2E7200]',
    'border-[#FFC800] bg-[#FFC800]/20 text-[#855C00]',
    'border-violet-400 bg-violet-100 text-violet-900',
    'border-pink-400 bg-pink-100 text-pink-900',
  ];

  const colorForLeft = (leftId: string) => {
    const idx = leftItems.findIndex((i) => i.id === leftId);
    return pairColors[Math.max(0, idx) % pairColors.length];
  };

  const handleRightSelect = (rightId: string) => {
    if (disabled || !selectedLeft) return;
    const next = { ...pairs };
    // Ensure 1-to-1 pairing by unbinding any previous left item pointing to rightId
    for (const [k, v] of Object.entries(next)) {
      if (v === rightId) delete next[k];
    }
    next[selectedLeft] = rightId;
    onChange({ pairs: next });

    const nextUnpaired = leftItems.find((l) => !next[l.id]);
    if (nextUnpaired) setSelectedLeft(nextUnpaired.id);
  };

  return (
    <div className="space-y-3">
      <p className="text-xs font-bold text-slate-500">
        1. Toque em um item da esquerda • 2. Toque no par correspondente da direita.
      </p>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="space-y-2.5">
          <p className="text-xs font-black uppercase tracking-wider text-slate-500">Conceito</p>
          {leftItems.map((left) => {
            const pairedRightId = pairs[left.id];
            const isSelected = selectedLeft === left.id;
            return (
              <button
                key={left.id}
                type="button"
                disabled={disabled}
                onClick={() => setSelectedLeft(left.id)}
                className={`flex min-h-12 w-full items-center justify-between gap-2 rounded-2xl border-2 px-3.5 py-2.5 text-left text-sm font-bold transition cursor-pointer ${
                  isSelected
                    ? 'border-[#1CB0F6] ring-2 ring-[#1CB0F6]/30 bg-white'
                    : pairedRightId
                      ? colorForLeft(left.id)
                      : 'border-slate-200 bg-white text-slate-800'
                }`}
              >
                <MathText text={left.text} />
                {pairedRightId && <Link2 className="h-4 w-4 shrink-0" aria-hidden="true" />}
              </button>
            );
          })}
        </div>

        <div className="space-y-2.5">
          <p className="text-xs font-black uppercase tracking-wider text-slate-500">
            Correspondência
          </p>
          {rightItems.map((right) => {
            const ownerLeftId = Object.entries(pairs).find(([, rId]) => rId === right.id)?.[0];
            return (
              <button
                key={right.id}
                type="button"
                disabled={disabled}
                onClick={() => handleRightSelect(right.id)}
                className={`flex min-h-12 w-full items-center justify-between gap-2 rounded-2xl border-2 px-3.5 py-2.5 text-left text-sm font-bold transition cursor-pointer ${
                  ownerLeftId
                    ? colorForLeft(ownerLeftId)
                    : 'border-slate-200 bg-white text-slate-800 hover:border-[#1CB0F6]'
                }`}
              >
                <MathText text={right.text} />
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/* 4. OrderingExercise — @dnd-kit drag-and-drop PLUS accessible up/down buttons */
function SortableOrderItem({
  item,
  index,
  total,
  disabled,
  onMove,
}: {
  item: PairItem;
  index: number;
  total: number;
  disabled: boolean;
  onMove: (from: number, to: number) => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: item.id,
    disabled,
  });

  return (
    <div
      ref={setNodeRef}
      style={{
        transform: CSS.Transform.toString(transform),
        transition,
      }}
      className={`flex min-h-13 items-center gap-2.5 rounded-2xl border-2 bg-white px-3 py-2.5 shadow-xs ${
        isDragging ? 'z-20 border-[#1CB0F6] shadow-md' : 'border-slate-200'
      }`}
    >
      <button
        type="button"
        disabled={disabled}
        aria-label={`Arrastar ${item.text}`}
        className="flex h-9 w-8 shrink-0 items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-grab"
        {...attributes}
        {...listeners}
      >
        <GripVertical className="h-5 w-5" aria-hidden="true" />
      </button>
      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-slate-100 text-xs font-black text-slate-700">
        {index + 1}
      </span>
      <MathText text={item.text} className="min-w-0 flex-1 text-sm font-bold text-slate-800" />
      <div className="flex shrink-0 items-center gap-1">
        <button
          type="button"
          disabled={disabled || index === 0}
          onClick={() => onMove(index, index - 1)}
          aria-label={`Mover ${item.text} para cima`}
          className="flex h-8 w-8 items-center justify-center rounded-xl border border-slate-200 text-slate-600 disabled:opacity-30 cursor-pointer"
        >
          <ArrowUp className="h-4 w-4" aria-hidden="true" />
        </button>
        <button
          type="button"
          disabled={disabled || index === total - 1}
          onClick={() => onMove(index, index + 1)}
          aria-label={`Mover ${item.text} para baixo`}
          className="flex h-8 w-8 items-center justify-center rounded-xl border border-slate-200 text-slate-600 disabled:opacity-30 cursor-pointer"
        >
          <ArrowDown className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

export function OrderingExercise({ payload, value, disabled, onChange }: ExerciseInputProps) {
  const rawItems = useMemo(() => (payload.items as PairItem[]) || [], [payload.items]);
  const orderedIds = useMemo(
    () => (value?.ordered_ids as string[]) || rawItems.map((i) => i.id),
    [value?.ordered_ids, rawItems],
  );
  const itemsById = useMemo(() => new Map(rawItems.map((i) => [i.id, i])), [rawItems]);
  const orderedItems = orderedIds
    .map((id) => itemsById.get(id))
    .filter((i): i is PairItem => Boolean(i));

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const commitOrder = (nextIds: string[]) => {
    onChange({ ordered_ids: nextIds });
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIdx = orderedIds.indexOf(String(active.id));
    const newIdx = orderedIds.indexOf(String(over.id));
    if (oldIdx !== -1 && newIdx !== -1) {
      commitOrder(arrayMove(orderedIds, oldIdx, newIdx));
    }
  };

  const handleMove = (from: number, to: number) => {
    if (to < 0 || to >= orderedIds.length) return;
    commitOrder(arrayMove(orderedIds, from, to));
  };

  return (
    <div className="space-y-2.5">
      <p className="text-xs font-bold text-slate-500">
        Arraste os cartões ou use as setas para definir a ordem correta.
      </p>
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
        <SortableContext items={orderedIds} strategy={verticalListSortingStrategy}>
          <div className="space-y-2.5">
            {orderedItems.map((item, idx) => (
              <SortableOrderItem
                key={item.id}
                item={item}
                index={idx}
                total={orderedItems.length}
                disabled={disabled}
                onMove={handleMove}
              />
            ))}
          </div>
        </SortableContext>
      </DndContext>
    </div>
  );
}

/* 5. Flashcard — self-assessment recall rating */
export function Flashcard({ payload, value, disabled, onChange }: ExerciseInputProps) {
  const front = String(payload.front || '');
  const hint = String(payload.hint || '');
  const [showHint, setShowHint] = useState(false);
  const currentRating = String(value?.rating || '');

  const ratings = [
    { id: 'again', label: 'De novo', tone: 'coral' as const },
    { id: 'hard', label: 'Difícil', tone: 'gold' as const },
    { id: 'good', label: 'Bom', tone: 'sky' as const },
    { id: 'easy', label: 'Fácil', tone: 'brand' as const },
  ];

  return (
    <div className="space-y-4">
      <div className="rounded-3xl border-2 border-[#1CB0F6]/40 bg-gradient-to-br from-sky-50/70 to-white p-6 text-center shadow-xs">
        <p className="text-xs font-black uppercase tracking-wider text-[#0C6E9E]">Frente do cartão</p>
        <MathText text={front} className="mt-3 text-lg font-black text-slate-900" />
        {hint && (
          <div className="mt-4">
            {showHint ? (
              <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs font-bold text-amber-800">
                Dica: {hint}
              </p>
            ) : (
              <Button variant="ghost" size="sm" onClick={() => setShowHint(true)}>
                <RotateCw className="h-3.5 w-3.5" aria-hidden="true" /> Ver dica
              </Button>
            )}
          </div>
        )}
      </div>

      <div className="space-y-2">
        <p className="text-center text-xs font-bold text-slate-600">
          Tente lembrar a resposta mentalmente e avalie seu nível de recordação (o verso oficial
          aparecerá ao confirmar):
        </p>
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          {ratings.map((r) => (
            <Button
              key={r.id}
              variant={currentRating === r.id ? r.tone : 'outline'}
              size="md"
              disabled={disabled}
              onClick={() => onChange({ rating: r.id })}
            >
              {r.label}
            </Button>
          ))}
        </div>
      </div>
    </div>
  );
}

/* 6. FillBlankExercise */
export function FillBlankExercise({ payload, value, disabled, onChange }: ExerciseInputProps) {
  const template = String(payload.template || '');
  const blanks = (payload.blanks as BlankSpec[]) || [];
  const currentBlanks = (value?.blanks as Record<string, string>) || {};

  const updateBlank = (id: string, text: string) => {
    onChange({ blanks: { ...currentBlanks, [id]: text } });
  };

  return (
    <div className="space-y-4">
      <div className="rounded-3xl border-2 border-slate-200 bg-slate-50 p-5">
        <MathText text={template} className="text-base font-bold leading-relaxed text-slate-900" />
      </div>
      <div className="space-y-3">
        {blanks.map((blank, idx) => (
          <label key={blank.id} className="block space-y-1">
            <span className="text-xs font-extrabold uppercase tracking-wider text-slate-600">
              Lacuna {idx + 1} ({blank.id})
            </span>
            <Input
              disabled={disabled}
              placeholder={blank.placeholder || 'Digite sua resposta'}
              value={currentBlanks[blank.id] || ''}
              onChange={(e) => updateBlank(blank.id, e.target.value)}
            />
          </label>
        ))}
      </div>
    </div>
  );
}

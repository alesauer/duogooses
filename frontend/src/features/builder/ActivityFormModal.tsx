import { useState } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import type {
  ActivityType,
  AuthorActivity,
  BloomLevel,
  Competency,
  DifficultyLevel,
} from '@/api/types';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Input, Textarea } from '@/components/ui/Input';

interface ActivityFormModalProps {
  competencies: Competency[];
  initialActivity?: (AuthorActivity & { xp_reward?: number | null }) | null;
  onClose: () => void;
  onSave: (payload: Record<string, unknown>, activityId?: string) => Promise<void>;
}

const ACTIVITY_TYPES: Array<{ id: ActivityType; label: string }> = [
  { id: 'multiple_choice', label: 'Múltipla Escolha' },
  { id: 'true_false', label: 'Verdadeiro ou Falso' },
  { id: 'matching', label: 'Associação de Pares' },
  { id: 'ordering', label: 'Ordenação Lógica' },
  { id: 'flashcard', label: 'Flashcard' },
  { id: 'fill_blank', label: 'Preencher Lacunas' },
];

export function ActivityFormModal({
  competencies,
  initialActivity,
  onClose,
  onSave,
}: ActivityFormModalProps) {
  const cp = initialActivity?.content_payload ?? {};
  const ak = initialActivity?.answer_key ?? {};

  const [activityType, setActivityType] = useState<ActivityType>(
    initialActivity?.activity_type ?? 'multiple_choice',
  );
  const [prompt, setPrompt] = useState(initialActivity?.prompt ?? '');
  const [instruction, setInstruction] = useState(initialActivity?.instruction ?? '');
  const [difficulty, setDifficulty] = useState<DifficultyLevel>(
    initialActivity?.difficulty ?? 'medium',
  );
  const [bloomLevel, setBloomLevel] = useState<BloomLevel>(
    initialActivity?.bloom_level ?? 'understand',
  );
  const [competencyId, setCompetencyId] = useState<string>(
    initialActivity?.competency_id ?? competencies[0]?.id ?? '',
  );
  const [xpReward, setXpReward] = useState<string>(
    initialActivity?.xp_reward !== undefined && initialActivity?.xp_reward !== null
      ? String(initialActivity.xp_reward)
      : '',
  );
  const [explanation, setExplanation] = useState(initialActivity?.explanation ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [options, setOptions] = useState<Array<{ id: string; text: string }>>(
    Array.isArray(cp.options)
      ? (cp.options as Array<{ id: string; text: string }>)
      : [
          { id: 'a', text: '' },
          { id: 'b', text: '' },
          { id: 'c', text: '' },
        ],
  );
  const [correctOptId, setCorrectOptId] = useState<string>(
    Array.isArray(ak.correct_option_ids) && ak.correct_option_ids.length > 0
      ? String(ak.correct_option_ids[0])
      : 'a',
  );

  const [tfStatement, setTfStatement] = useState(String(cp.statement ?? ''));
  const [tfCorrect, setTfCorrect] = useState(
    typeof ak.correct === 'boolean' ? ak.correct : true,
  );

  const [pairs, setPairs] = useState<Array<{ id: string; left: string; right: string }>>(() => {
    const lefts = Array.isArray(cp.left_items)
      ? (cp.left_items as Array<{ id: string; text: string }>)
      : [];
    const rights = Array.isArray(cp.right_items)
      ? (cp.right_items as Array<{ id: string; text: string }>)
      : [];
    const keyMap = (ak.pairs as Record<string, string>) || {};
    if (lefts.length >= 2) {
      return lefts.map((l, i) => {
        const rId = keyMap[l.id];
        const rObj = rights.find((r) => r.id === rId) ?? rights[i];
        return { id: String(i + 1), left: l.text, right: rObj?.text ?? '' };
      });
    }
    return [
      { id: '1', left: '', right: '' },
      { id: '2', left: '', right: '' },
    ];
  });

  const [orderItems, setOrderItems] = useState<Array<{ id: string; text: string }>>(() => {
    if (Array.isArray(cp.items) && cp.items.length >= 2) {
      return (cp.items as Array<{ id: string; text: string }>).map((it, idx) => ({
        id: it.id || `s${idx + 1}`,
        text: it.text,
      }));
    }
    return [
      { id: 's1', text: '' },
      { id: 's2', text: '' },
      { id: 's3', text: '' },
    ];
  });

  const [fcFront, setFcFront] = useState(String(cp.front ?? ''));
  const [fcHint, setFcHint] = useState(String(cp.hint ?? ''));
  const [fcBack, setFcBack] = useState(String(ak.back ?? ''));

  const [fbTemplate, setFbTemplate] = useState(
    String(cp.template ?? 'O conceito principal é {{b1}}.'),
  );
  const [fbAnswers, setFbAnswers] = useState(() => {
    const map = (ak.accepted_answers as Record<string, string[]>) || {};
    return Array.isArray(map.b1) ? map.b1.join(', ') : '';
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    let content_payload: Record<string, unknown> = {};
    let answer_key: Record<string, unknown> = {};

    if (activityType === 'multiple_choice') {
      const filled = options.filter((o) => o.text.trim());
      if (filled.length < 2) {
        setError('Informe pelo menos 2 alternativas.');
        return;
      }
      content_payload = { options: filled, multi_select: false };
      answer_key = { correct_option_ids: [correctOptId] };
    } else if (activityType === 'true_false') {
      content_payload = { statement: tfStatement.trim() };
      answer_key = { correct: tfCorrect };
    } else if (activityType === 'matching') {
      const valid = pairs.filter((p) => p.left.trim() && p.right.trim());
      if (valid.length < 2) {
        setError('Informe pelo menos 2 pares completos.');
        return;
      }
      content_payload = {
        left_items: valid.map((p) => ({ id: `l${p.id}`, text: p.left.trim() })),
        right_items: valid.map((p) => ({ id: `r${p.id}`, text: p.right.trim() })),
      };
      answer_key = {
        pairs: Object.fromEntries(valid.map((p) => [`l${p.id}`, `r${p.id}`])),
      };
    } else if (activityType === 'ordering') {
      const valid = orderItems.filter((i) => i.text.trim());
      if (valid.length < 2) {
        setError('Informe pelo menos 2 etapas na ordem correta.');
        return;
      }
      content_payload = { items: valid.map((i) => ({ id: i.id, text: i.text.trim() })) };
      answer_key = { correct_order: valid.map((i) => i.id) };
    } else if (activityType === 'flashcard') {
      content_payload = { front: fcFront.trim(), hint: fcHint.trim() };
      answer_key = { back: fcBack.trim() };
    } else if (activityType === 'fill_blank') {
      const accepted = fbAnswers
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      if (!accepted.length) {
        setError('Informe pelo menos uma resposta aceita para {{b1}}.');
        return;
      }
      content_payload = {
        template: fbTemplate.trim(),
        blanks: [{ id: 'b1', placeholder: 'Resposta...' }],
      };
      answer_key = { accepted_answers: { b1: accepted } };
    }

    setSaving(true);
    try {
      await onSave(
        {
          activity_type: activityType,
          prompt: prompt.trim(),
          instruction: instruction.trim(),
          difficulty,
          bloom_level: bloomLevel,
          competency_id: competencyId || null,
          xp_reward: xpReward.trim() === '' ? null : Number(xpReward),
          content_payload,
          answer_key,
          explanation: explanation.trim(),
        },
        initialActivity?.id,
      );
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao salvar atividade.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={initialActivity ? 'Editar atividade' : 'Nova atividade'}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
    >
      <Card className="max-h-[90dvh] w-full max-w-2xl overflow-y-auto p-6">
        <div className="flex items-center justify-between gap-2 pb-3">
          <h2 className="text-xl font-black text-slate-900">
            {initialActivity ? 'Editar Atividade' : 'Nova Atividade Interativa'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 cursor-pointer"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {error && (
          <div className="mb-4 rounded-2xl border-2 border-[#FF6B6B] bg-[#FF6B6B]/10 p-3 text-xs font-bold text-[#B42323]">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
            <label className="space-y-1 sm:col-span-2">
              <span className="text-xs font-extrabold uppercase text-slate-600">Tipo</span>
              <select
                value={activityType}
                onChange={(e) => setActivityType(e.target.value as ActivityType)}
                className="min-h-11 w-full rounded-2xl border-2 border-slate-200 bg-slate-50 px-3 text-sm font-bold"
              >
                {ACTIVITY_TYPES.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1">
              <span className="text-xs font-extrabold uppercase text-slate-600">Dificuldade</span>
              <select
                value={difficulty}
                onChange={(e) => setDifficulty(e.target.value as DifficultyLevel)}
                className="min-h-11 w-full rounded-2xl border-2 border-slate-200 bg-slate-50 px-3 text-sm font-bold"
              >
                <option value="easy">Fácil (10 XP)</option>
                <option value="medium">Média (15 XP)</option>
                <option value="hard">Difícil (20 XP)</option>
              </select>
            </label>

            <label className="space-y-1">
              <span className="text-xs font-extrabold uppercase text-slate-600">XP (opcional)</span>
              <Input
                type="number"
                min={0}
                max={500}
                placeholder="Padrão"
                value={xpReward}
                onChange={(e) => setXpReward(e.target.value)}
              />
            </label>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="space-y-1">
              <span className="text-xs font-extrabold uppercase text-slate-600">Bloom</span>
              <select
                value={bloomLevel}
                onChange={(e) => setBloomLevel(e.target.value as BloomLevel)}
                className="min-h-11 w-full rounded-2xl border-2 border-slate-200 bg-slate-50 px-3 text-sm font-bold"
              >
                <option value="remember">Lembrar</option>
                <option value="understand">Compreender</option>
                <option value="apply">Aplicar</option>
                <option value="analyze">Analisar</option>
                <option value="evaluate">Avaliar</option>
                <option value="create">Criar</option>
              </select>
            </label>

            {competencies.length > 0 && (
              <label className="space-y-1">
                <span className="text-xs font-extrabold uppercase text-slate-600">Competência</span>
                <select
                  value={competencyId}
                  onChange={(e) => setCompetencyId(e.target.value)}
                  className="min-h-11 w-full rounded-2xl border-2 border-slate-200 bg-slate-50 px-3 text-sm font-bold"
                >
                  <option value="">Sem competência</option>
                  {competencies.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.code} — {c.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>

          <label className="block space-y-1">
            <span className="text-xs font-extrabold uppercase text-slate-600">Enunciado *</span>
            <Textarea
              required
              rows={2}
              placeholder="Pergunta ou comando da atividade (suporta KaTeX $...$)..."
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
            />
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-extrabold uppercase text-slate-600">Instrução curta</span>
            <Input
              placeholder="Ex.: Selecione a alternativa correta."
              value={instruction}
              onChange={(e) => setInstruction(e.target.value)}
            />
          </label>

          <div className="space-y-3 rounded-2xl border-2 border-slate-200 bg-slate-50/70 p-4">
            {activityType === 'multiple_choice' && (
              <>
                <p className="text-xs font-black uppercase text-slate-600">
                  Alternativas (marque a correta)
                </p>
                {options.map((opt, idx) => (
                  <div key={opt.id} className="flex items-center gap-2">
                    <input
                      type="radio"
                      name="correct_mc"
                      checked={correctOptId === opt.id}
                      onChange={() => setCorrectOptId(opt.id)}
                      className="h-5 w-5 accent-[#58CC02]"
                    />
                    <Input
                      required
                      placeholder={`Alternativa ${opt.id.toUpperCase()}`}
                      value={opt.text}
                      onChange={(e) => {
                        const next = [...options];
                        next[idx] = { ...opt, text: e.target.value };
                        setOptions(next);
                      }}
                    />
                    {options.length > 2 && (
                      <button
                        type="button"
                        onClick={() => setOptions(options.filter((_, i) => i !== idx))}
                        className="text-slate-400 hover:text-red-500 cursor-pointer"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                ))}
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() =>
                    setOptions([...options, { id: String.fromCharCode(97 + options.length), text: '' }])
                  }
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" /> Adicionar alternativa
                </Button>
              </>
            )}

            {activityType === 'true_false' && (
              <>
                <label className="block space-y-1">
                  <span className="text-xs font-black uppercase text-slate-600">Afirmação *</span>
                  <Textarea
                    required
                    rows={2}
                    value={tfStatement}
                    onChange={(e) => setTfStatement(e.target.value)}
                    placeholder="Escreva a afirmação a ser julgada..."
                  />
                </label>
                <div className="flex gap-3">
                  <Button
                    variant={tfCorrect ? 'brand' : 'outline'}
                    size="sm"
                    onClick={() => setTfCorrect(true)}
                  >
                    Gabarito: Verdadeiro
                  </Button>
                  <Button
                    variant={!tfCorrect ? 'coral' : 'outline'}
                    size="sm"
                    onClick={() => setTfCorrect(false)}
                  >
                    Gabarito: Falso
                  </Button>
                </div>
              </>
            )}

            {activityType === 'matching' && (
              <>
                <p className="text-xs font-black uppercase text-slate-600">Pares corretos</p>
                {pairs.map((p, idx) => (
                  <div key={p.id} className="grid grid-cols-2 gap-2">
                    <Input
                      required
                      placeholder={`Conceito ${idx + 1}`}
                      value={p.left}
                      onChange={(e) => {
                        const next = [...pairs];
                        next[idx] = { ...p, left: e.target.value };
                        setPairs(next);
                      }}
                    />
                    <Input
                      required
                      placeholder={`Definição ${idx + 1}`}
                      value={p.right}
                      onChange={(e) => {
                        const next = [...pairs];
                        next[idx] = { ...p, right: e.target.value };
                        setPairs(next);
                      }}
                    />
                  </div>
                ))}
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() =>
                    setPairs([...pairs, { id: String(pairs.length + 1), left: '', right: '' }])
                  }
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" /> Adicionar par
                </Button>
              </>
            )}

            {activityType === 'ordering' && (
              <>
                <p className="text-xs font-black uppercase text-slate-600">
                  Etapas na ordem correta (serão embaralhadas para o aluno)
                </p>
                {orderItems.map((it, idx) => (
                  <Input
                    key={it.id}
                    required
                    placeholder={`Passo ${idx + 1}`}
                    value={it.text}
                    onChange={(e) => {
                      const next = [...orderItems];
                      next[idx] = { ...it, text: e.target.value };
                      setOrderItems(next);
                    }}
                  />
                ))}
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() =>
                    setOrderItems([...orderItems, { id: `s${orderItems.length + 1}`, text: '' }])
                  }
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" /> Adicionar etapa
                </Button>
              </>
            )}

            {activityType === 'flashcard' && (
              <>
                <Input
                  required
                  placeholder="Frente do cartão (conceito/pergunta)"
                  value={fcFront}
                  onChange={(e) => setFcFront(e.target.value)}
                />
                <Input
                  placeholder="Dica opcional"
                  value={fcHint}
                  onChange={(e) => setFcHint(e.target.value)}
                />
                <Textarea
                  required
                  rows={2}
                  placeholder="Verso do cartão (resposta oficial)"
                  value={fcBack}
                  onChange={(e) => setFcBack(e.target.value)}
                />
              </>
            )}

            {activityType === 'fill_blank' && (
              <>
                <Textarea
                  required
                  rows={2}
                  value={fbTemplate}
                  onChange={(e) => setFbTemplate(e.target.value)}
                  placeholder="Use {{b1}} para indicar a lacuna no texto."
                />
                <Input
                  required
                  value={fbAnswers}
                  onChange={(e) => setFbAnswers(e.target.value)}
                  placeholder="Respostas aceitas separadas por vírgula"
                />
              </>
            )}
          </div>

          <label className="block space-y-1">
            <span className="text-xs font-extrabold uppercase text-slate-600">
              Explicação pedagógica (feedback)
            </span>
            <Textarea
              rows={2}
              placeholder="Explique o porquê da resposta correta..."
              value={explanation}
              onChange={(e) => setExplanation(e.target.value)}
            />
          </label>

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={onClose}>
              Cancelar
            </Button>
            <Button type="submit" variant="brand" disabled={saving}>
              {saving ? 'Salvando...' : initialActivity ? 'Salvar alterações' : 'Salvar atividade'}
            </Button>
          </div>
        </form>
      </Card>
    </div>
  );
}

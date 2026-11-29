import { useEffect, useState } from 'react';
import { Bot, CheckCircle2, CloudOff, Sparkles, XCircle } from 'lucide-react';
import { api } from '@/api/endpoints';
import type { AIExplanationResponse, AttemptResponse, StudentActivity } from '@/api/types';
import { MathText } from '@/components/MathText';
import { Button } from '@/components/ui/Button';
import { Badge, Card } from '@/components/ui/Card';
import {
  FillBlankExercise,
  Flashcard,
  MatchingExercise,
  OrderingExercise,
  QuizCard,
  TrueFalse,
} from './ExerciseRenderers';
import { Mascot } from './Mascot';
import { XPReward } from './GamificationWidgets';

interface ExerciseShellProps {
  activity: StudentActivity;
  submitting: boolean;
  result: AttemptResponse | null;
  offlineSaved?: boolean;
  previewMode?: boolean;
  onSubmit: (answer: Record<string, unknown>) => void;
  onNext: () => void;
}

const TYPE_LABELS: Record<StudentActivity['activity_type'], string> = {
  multiple_choice: 'Múltipla escolha',
  true_false: 'Verdadeiro ou Falso',
  matching: 'Associação de pares',
  ordering: 'Ordenação lógica',
  flashcard: 'Flashcard',
  fill_blank: 'Preencher lacunas',
};

function defaultAnswerFor(activity: StudentActivity): Record<string, unknown> | null {
  if (activity.activity_type === 'ordering') {
    const items = (activity.content_payload.items as Array<{ id: string }>) || [];
    return { ordered_ids: items.map((i) => i.id) };
  }
  return null;
}

function isAnswerReady(activity: StudentActivity, answer: Record<string, unknown> | null): boolean {
  if (!answer) return false;
  switch (activity.activity_type) {
    case 'multiple_choice':
      return Array.isArray(answer.selected_option_ids) && answer.selected_option_ids.length > 0;
    case 'true_false':
      return typeof answer.value === 'boolean';
    case 'matching': {
      const left = (activity.content_payload.left_items as Array<{ id: string }>) || [];
      const pairs = (answer.pairs as Record<string, string>) || {};
      return left.length > 0 && Object.keys(pairs).length >= left.length;
    }
    case 'ordering':
      return Array.isArray(answer.ordered_ids) && answer.ordered_ids.length > 0;
    case 'flashcard':
      return typeof answer.rating === 'string' && answer.rating.length > 0;
    case 'fill_blank': {
      const blanks = (activity.content_payload.blanks as Array<{ id: string }>) || [];
      const map = (answer.blanks as Record<string, string>) || {};
      return blanks.every((b) => Boolean((map[b.id] || '').trim()));
    }
    default:
      return false;
  }
}

export function ExerciseShell({
  activity,
  submitting,
  result,
  offlineSaved = false,
  previewMode = false,
  onSubmit,
  onNext,
}: ExerciseShellProps) {
  const [answer, setAnswer] = useState<Record<string, unknown> | null>(() =>
    defaultAnswerFor(activity),
  );
  const [aiHelp, setAiHelp] = useState<AIExplanationResponse | null>(null);
  const [loadingAi, setLoadingAi] = useState(false);

  useEffect(() => {
    setAnswer(defaultAnswerFor(activity));
    setAiHelp(null);
  }, [activity]);

  const locked = Boolean(result) || offlineSaved;
  const ready = isAnswerReady(activity, answer);

  const handleAskAI = async () => {
    if (!result?.attempt_id || loadingAi) return;
    setLoadingAi(true);
    try {
      const res = await api.explainErrorWithAI(result.attempt_id);
      setAiHelp(res);
    } catch {
      // ignore gracefully
    } finally {
      setLoadingAi(false);
    }
  };

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-5 px-4 py-5 pb-32">
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone="sky">{TYPE_LABELS[activity.activity_type]}</Badge>
        <Badge tone="neutral">Dificuldade: {activity.difficulty}</Badge>
        <Badge tone="purple">Bloom: {activity.bloom_level}</Badge>
      </div>

      <div className="space-y-1.5">
        <MathText text={activity.prompt} className="text-xl font-black leading-snug text-slate-900" />
        {activity.instruction && (
          <p className="text-sm font-semibold text-slate-500">{activity.instruction}</p>
        )}
      </div>

      <div>
        {activity.activity_type === 'multiple_choice' && (
          <QuizCard
            payload={activity.content_payload}
            value={answer}
            disabled={locked}
            onChange={setAnswer}
          />
        )}
        {activity.activity_type === 'true_false' && (
          <TrueFalse
            payload={activity.content_payload}
            value={answer}
            disabled={locked}
            onChange={setAnswer}
          />
        )}
        {activity.activity_type === 'matching' && (
          <MatchingExercise
            payload={activity.content_payload}
            value={answer}
            disabled={locked}
            onChange={setAnswer}
          />
        )}
        {activity.activity_type === 'ordering' && (
          <OrderingExercise
            payload={activity.content_payload}
            value={answer}
            disabled={locked}
            onChange={setAnswer}
          />
        )}
        {activity.activity_type === 'flashcard' && (
          <Flashcard
            payload={activity.content_payload}
            value={answer}
            disabled={locked}
            onChange={setAnswer}
          />
        )}
        {activity.activity_type === 'fill_blank' && (
          <FillBlankExercise
            payload={activity.content_payload}
            value={answer}
            disabled={locked}
            onChange={setAnswer}
          />
        )}
      </div>

      {/* Feedback Banner */}
      {offlineSaved && (
        <Card className="border-[#FFC800] bg-[#FFC800]/15">
          <div className="flex items-start gap-3">
            <CloudOff className="mt-0.5 h-6 w-6 shrink-0 text-[#855C00]" aria-hidden="true" />
            <div className="space-y-1">
              <p className="text-sm font-black text-[#855C00]">
                Resposta salva offline (aguardando validação do servidor)
              </p>
              <p className="text-xs font-semibold text-slate-700">
                Sua resposta foi registrada na fila local com identificador idempotente e será
                corrigida oficialmente quando a conexão voltar.
              </p>
            </div>
          </div>
        </Card>
      )}

      {result && (
        <Card
          role="status"
          aria-live="polite"
          className={
            result.is_correct
              ? 'border-[#58CC02] bg-[#58CC02]/10'
              : 'border-[#FF6B6B] bg-[#FF6B6B]/10'
          }
        >
          <div className="flex items-start gap-3.5">
            {result.is_correct ? (
              <CheckCircle2 className="mt-0.5 h-7 w-7 shrink-0 text-[#46A302]" aria-hidden="true" />
            ) : (
              <XCircle className="mt-0.5 h-7 w-7 shrink-0 text-[#DC4C4C]" aria-hidden="true" />
            )}
            <div className="min-w-0 flex-1 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p
                  className={`text-base font-black ${
                    result.is_correct ? 'text-[#2E7200]' : 'text-[#B42323]'
                  }`}
                >
                  {result.is_correct ? 'Excelente!' : 'Quase lá — vamos entender o porquê!'}
                </p>
                {result.xp_awarded > 0 && <XPReward xp={result.xp_awarded} />}
              </div>

              {activity.activity_type === 'flashcard' &&
                typeof result.correct_answer_summary?.back === 'string' && (
                  <div className="rounded-2xl border border-slate-200 bg-white p-3">
                    <p className="text-[11px] font-black uppercase text-slate-500">
                      Verso do cartão
                    </p>
                    <MathText
                      text={result.correct_answer_summary.back}
                      className="mt-1 text-sm font-bold text-slate-900"
                    />
                  </div>
                )}

              <MathText
                text={result.feedback_message}
                className="text-sm font-semibold text-slate-800"
              />

              {!result.is_correct && !previewMode && result.attempt_id && (
                <div className="pt-1">
                  {aiHelp ? (
                    <div className="space-y-2 rounded-2xl border-2 border-[#1CB0F6]/40 bg-white p-3.5">
                      <p className="flex items-center gap-1.5 text-xs font-black text-[#0C6E9E]">
                        <Bot className="h-4 w-4" aria-hidden="true" /> Tutor IA ({aiHelp.provider_mode})
                      </p>
                      <p className="text-xs font-bold text-slate-800">
                        {aiHelp.explanation.summary}
                      </p>
                      {aiHelp.explanation.guided_steps.length > 0 && (
                        <ul className="space-y-1 text-xs font-semibold text-slate-600">
                          {aiHelp.explanation.guided_steps.map((s) => (
                            <li key={s}>{s}</li>
                          ))}
                        </ul>
                      )}
                      {aiHelp.explanation.study_tip && (
                        <p className="text-xs font-bold text-[#2E7200]">
                          Dica: {aiHelp.explanation.study_tip}
                        </p>
                      )}
                    </div>
                  ) : (
                    <Button variant="sky" size="sm" onClick={handleAskAI} disabled={loadingAi}>
                      <Sparkles className="h-4 w-4" aria-hidden="true" />
                      {loadingAi ? 'Consultando Tutor IA...' : 'Explicar erro com Tutor IA'}
                    </Button>
                  )}
                </div>
              )}
            </div>
          </div>
        </Card>
      )}

      {/* Fixed Bottom Action Footer */}
      <div
        className="fixed inset-x-0 bottom-0 z-30 border-t-2 border-slate-200 bg-white/95 px-4 py-3.5 backdrop-blur"
        style={{ paddingBottom: 'calc(0.875rem + env(safe-area-inset-bottom))' }}
      >
        <div className="mx-auto flex max-w-2xl items-center justify-between gap-4">
          <div className="hidden sm:block">
            <Mascot
              size="sm"
              mood={
                result ? (result.is_correct ? 'celebrating' : 'encouraging') : 'happy'
              }
            />
          </div>
          {locked ? (
            <Button
              variant={result?.is_correct || offlineSaved ? 'brand' : 'sky'}
              size="lg"
              className="w-full sm:w-64"
              onClick={onNext}
            >
              Continuar
            </Button>
          ) : (
            <Button
              variant="brand"
              size="lg"
              className="w-full sm:w-64"
              disabled={!ready || submitting}
              onClick={() => answer && onSubmit(answer)}
            >
              {submitting ? 'Verificando...' : previewMode ? 'Simular resposta' : 'Verificar resposta'}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

import { useState } from 'react';
import { CheckCircle2, RotateCcw } from 'lucide-react';
import { api } from '@/api/endpoints';
import type { AttemptResponse, DueReviewItem } from '@/api/types';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ExerciseShell } from './ExerciseShell';
import { Mascot } from './Mascot';

interface ReviewSessionProps {
  items: DueReviewItem[];
  onFinished: () => void;
}

export function ReviewSession({ items, onFinished }: ReviewSessionProps) {
  const [index, setIndex] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<AttemptResponse | null>(null);
  const [doneCount, setDoneCount] = useState(0);

  if (items.length === 0) {
    return (
      <Card className="py-10 text-center">
        <Mascot mood="happy" size="lg" className="mx-auto" />
        <h2 className="mt-4 text-xl font-black text-slate-900">Nenhuma revisão pendente agora!</h2>
        <p className="mt-1 text-sm font-semibold text-slate-600">
          Conforme você pratica lições, o motor adaptativo agenda revisões espaçadas para reforçar
          retenção de longo prazo.
        </p>
      </Card>
    );
  }

  if (index >= items.length) {
    return (
      <Card className="space-y-4 py-10 text-center">
        <CheckCircle2 className="mx-auto h-14 w-14 text-[#58CC02]" aria-hidden="true" />
        <h2 className="text-2xl font-black text-slate-900">Revisão concluída!</h2>
        <p className="text-sm font-semibold text-slate-600">
          Você revisou {doneCount} itens e fortaleceu sua memória de longo prazo.
        </p>
        <Button variant="brand" onClick={onFinished}>
          <RotateCcw className="h-4 w-4" aria-hidden="true" /> Atualizar fila
        </Button>
      </Card>
    );
  }

  const current = items[index];

  const handleSubmit = async (answer: Record<string, unknown>) => {
    setSubmitting(true);
    try {
      const res = await api.submitReview({
        review_item_id: current.review_item_id,
        submitted_answer: answer,
        client_event_id: `rev-${crypto.randomUUID()}`,
      });
      setResult(res);
      setDoneCount((c) => c + 1);
    } finally {
      setSubmitting(false);
    }
  };

  const handleNext = () => {
    setResult(null);
    setIndex((i) => i + 1);
  };

  return (
    <div className="space-y-2">
      <p className="text-center text-xs font-extrabold uppercase tracking-wider text-slate-500">
        Revisão espaçada • Item {index + 1} de {items.length} (intervalo atual:{' '}
        {current.interval_days}d)
      </p>
      <ExerciseShell
        activity={current.activity}
        submitting={submitting}
        result={result}
        onSubmit={handleSubmit}
        onNext={handleNext}
      />
    </div>
  );
}

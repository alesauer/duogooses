import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/api/endpoints';
import { SkillMastery } from '@/components/learning-ui/GamificationWidgets';
import { ReviewSession } from '@/components/learning-ui/ReviewSession';
import { Badge } from '@/components/ui/Card';

export function ReviewPage() {
  const queryClient = useQueryClient();
  const { data: due, isLoading } = useQuery({
    queryKey: ['reviews', 'due'],
    queryFn: () => api.getDueReviews(),
  });
  const { data: mastery } = useQuery({
    queryKey: ['mastery', 'me'],
    queryFn: () => api.getMyMastery(),
  });

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['reviews', 'due'] });
    void queryClient.invalidateQueries({ queryKey: ['mastery', 'me'] });
    void queryClient.invalidateQueries({ queryKey: ['gamification', 'me'] });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-black text-slate-900">Revisão Inteligente</h1>
          <p className="text-sm font-semibold text-slate-500">
            Repetição espaçada priorizada por erros recentes e competências em desenvolvimento.
          </p>
        </div>
        <Badge tone="sky">{due?.count ?? 0} na fila</Badge>
      </div>

      {isLoading ? (
        <p className="text-sm font-bold text-slate-500">Carregando fila de revisão...</p>
      ) : (
        <ReviewSession items={due?.items ?? []} onFinished={refresh} />
      )}

      <SkillMastery items={mastery?.items ?? []} />
    </div>
  );
}

import { ArrowLeft, CloudOff, Sparkles, Trophy, Zap } from 'lucide-react';
import { motion } from 'motion/react';
import { Button } from '@/components/ui/Button';
import { Badge, Card } from '@/components/ui/Card';
import { ProgressBar } from '@/components/ui/ProgressBar';
import { Mascot } from './Mascot';

interface LessonHeaderProps {
  title: string;
  currentStep: number;
  totalSteps: number;
  earnedXp: number;
  offlineMode?: boolean;
  previewMode?: boolean;
  onExit: () => void;
}

export function LessonHeader({
  title,
  currentStep,
  totalSteps,
  earnedXp,
  offlineMode = false,
  previewMode = false,
  onExit,
}: LessonHeaderProps) {
  const pct = totalSteps > 0 ? Math.round((currentStep / totalSteps) * 100) : 0;

  return (
    <header className="sticky top-0 z-30 border-b-2 border-slate-200 bg-white/95 px-4 py-3 backdrop-blur">
      <div className="mx-auto flex max-w-2xl items-center gap-3">
        <button
          type="button"
          onClick={onExit}
          aria-label="Sair da lição"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border-2 border-slate-200 text-slate-600 transition hover:bg-slate-100 cursor-pointer"
        >
          <ArrowLeft className="h-5 w-5" aria-hidden="true" />
        </button>

        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex items-center justify-between gap-2">
            <p className="truncate text-xs font-extrabold text-slate-600">{title}</p>
            <div className="flex items-center gap-1.5">
              {previewMode && <Badge tone="purple">Pré-visualização</Badge>}
              {offlineMode && (
                <Badge tone="gold">
                  <CloudOff className="h-3 w-3" aria-hidden="true" /> Offline
                </Badge>
              )}
              <span className="inline-flex items-center gap-1 text-xs font-black text-[#855C00]">
                <Zap className="h-3.5 w-3.5 fill-[#FFC800] text-[#D9A700]" aria-hidden="true" />
                {earnedXp} XP
              </span>
            </div>
          </div>
          <ProgressBar
            value={pct}
            color="brand"
            label={`Progresso da lição: ${currentStep} de ${totalSteps}`}
          />
        </div>
      </div>
    </header>
  );
}

interface CompletionCelebrationProps {
  lessonTitle: string;
  scorePct: number;
  totalXpEarned: number;
  completionBonusXp: number;
  streakDays: number;
  offlineQueued?: boolean;
  newlyUnlockedAchievements: Array<{ slug: string; title: string; xp_reward: number }>;
  onContinue: () => void;
}

export function CompletionCelebration({
  lessonTitle,
  scorePct,
  totalXpEarned,
  completionBonusXp,
  streakDays,
  offlineQueued = false,
  newlyUnlockedAchievements,
  onContinue,
}: CompletionCelebrationProps) {
  return (
    <div className="mx-auto flex min-h-[80dvh] max-w-lg flex-col items-center justify-center px-4 py-8 text-center">
      <motion.div
        initial={{ scale: 0.85, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ duration: 0.35 }}
        className="w-full space-y-6"
      >
        <div className="flex justify-center">
          <Mascot mood="celebrating" size="lg" />
        </div>

        <div className="space-y-1">
          <Badge tone="brand" className="px-3 py-1">
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" /> Lição concluída!
          </Badge>
          <h1 className="text-3xl font-black text-slate-900">Mandou bem demais!</h1>
          <p className="text-sm font-bold text-slate-600">{lessonTitle}</p>
        </div>

        {offlineQueued ? (
          <Card className="border-[#FFC800] bg-[#FFC800]/10 text-left">
            <p className="text-sm font-black text-[#855C00]">
              Respostas salvas na fila offline!
            </p>
            <p className="mt-1 text-xs font-semibold text-slate-700">
              Assim que sua conexão voltar, o servidor validará cada resposta e calculará seu XP e
              domínio oficial sem perder nenhum progresso.
            </p>
          </Card>
        ) : (
          <div className="grid grid-cols-3 gap-3">
            <Card className="border-[#FFC800]/70 bg-[#FFC800]/10 p-3.5">
              <p className="text-[11px] font-extrabold uppercase text-[#855C00]">XP Total</p>
              <p className="mt-1 text-2xl font-black text-slate-900">
                +{totalXpEarned + completionBonusXp}
              </p>
            </Card>
            <Card className="border-[#58CC02]/50 bg-[#58CC02]/10 p-3.5">
              <p className="text-[11px] font-extrabold uppercase text-[#2E7200]">Precisão</p>
              <p className="mt-1 text-2xl font-black text-slate-900">{Math.round(scorePct)}%</p>
            </Card>
            <Card className="border-orange-300 bg-orange-50 p-3.5">
              <p className="text-[11px] font-extrabold uppercase text-orange-700">Sequência</p>
              <p className="mt-1 text-2xl font-black text-slate-900">{streakDays}d</p>
            </Card>
          </div>
        )}

        {newlyUnlockedAchievements.length > 0 && (
          <Card className="space-y-2 border-[#FFC800] bg-amber-50/70 text-left">
            <p className="flex items-center gap-1.5 text-xs font-black uppercase text-amber-800">
              <Trophy className="h-4 w-4" aria-hidden="true" /> Novas conquistas desbloqueadas!
            </p>
            {newlyUnlockedAchievements.map((a) => (
              <div key={a.slug} className="flex items-center justify-between text-sm font-bold">
                <span className="text-slate-900">{a.title}</span>
                <Badge tone="gold">+{a.xp_reward} XP</Badge>
              </div>
            ))}
          </Card>
        )}

        <Button variant="brand" size="lg" className="w-full" onClick={onContinue}>
          Continuar jornada
        </Button>
      </motion.div>
    </div>
  );
}

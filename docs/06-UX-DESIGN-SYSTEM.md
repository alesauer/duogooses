# UX e Design System

## Direção
Experiência mobile-first inspirada em princípios de engajamento do Duolingo: trilha visual, metas, feedback imediato, celebrações, progressão e mascote. Criar identidade própria; não reproduzir logo, mascote, ilustrações, textos ou ativos protegidos.

## Princípios visuais
- Amigável, energético, acessível e legível.
- Botões e cartões com cantos arredondados.
- Hierarquia visual forte e pouco ruído.
- Ilustrações originais.
- Feedback visual e textual para acerto/erro.
- Animação com propósito; respeitar `prefers-reduced-motion`.

## Paleta inicial proposta
- Verde principal: `#58CC02`
- Azul: `#1CB0F6`
- Amarelo: `#FFC800`
- Coral: `#FF6B6B`
- Fundo claro: `#F7F8F5`
As cores são uma proposta de direção, não identidade final aprovada. Validar contraste e estados.

## Tipografia
Avaliar Nunito ou alternativa arredondada com boa legibilidade, licença adequada e cobertura de caracteres.

## Navegação
Mobile: barra inferior para Início, Estudar, Ranking/Comunidade (se ativado) e Perfil.
Desktop: navegação lateral adaptada.
A área administrativa/professor pode ter layout próprio, mas deve manter o mesmo sistema visual.

## Componentes internos
- LearningPath
- LessonNode
- LessonHeader
- ExerciseShell
- QuizCard
- TrueFalse
- MatchingExercise
- OrderingExercise
- Flashcard
- XPReward
- StreakWidget
- DailyGoal
- AchievementCard
- SkillMastery
- ReviewSession
- Mascot
- CompletionCelebration
- BottomNavigation
- ResponsiveSidebar

## Regras de implementação
- Componentes de domínio em `features/`; componentes reutilizáveis em `components/learning-ui/`.
- Evitar componentes genéricos com dezenas de flags.
- Estados de loading, vazio, erro, sucesso e offline devem ser projetados.
- Não depender de hover.
- Considerar safe areas do iOS.
- Testar em larguras pequenas e aparelhos reais.

## PWA e Capacitor
Não acoplar lógica de negócio a APIs específicas do navegador. Criar adaptadores para armazenamento, notificações e capacidades nativas. Capacitor é fase posterior; manter compatibilidade sem importar plugins nativos na camada de domínio.

import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { StudentActivity } from '@/api/types';
import { ExerciseShell } from '@/components/learning-ui/ExerciseShell';

describe('ExerciseShell interactive activity types', () => {
  it('renders and submits multiple choice activity', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    const activity: StudentActivity = {
      id: 'act-1',
      activity_version_id: 'av-1',
      activity_type: 'multiple_choice',
      difficulty: 'easy',
      bloom_level: 'understand',
      prompt: 'Qual medida é robusta a outliers?',
      instruction: 'Selecione uma opção.',
      content_payload: {
        options: [
          { id: 'a', text: 'Média' },
          { id: 'b', text: 'Mediana' },
        ],
        multi_select: false,
      },
      competency_id: null,
      position: 0,
    };

    render(
      <ExerciseShell
        activity={activity}
        submitting={false}
        result={null}
        onSubmit={onSubmit}
        onNext={vi.fn()}
      />,
    );

    const submitBtn = screen.getByRole('button', { name: /verificar resposta/i });
    expect(submitBtn).toBeDisabled();

    await user.click(screen.getByRole('button', { name: /mediana/i }));
    expect(submitBtn).toBeEnabled();

    await user.click(submitBtn);
    expect(onSubmit).toHaveBeenCalledWith({ selected_option_ids: ['b'] });
  });

  it('renders and submits true/false activity', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    const activity: StudentActivity = {
      id: 'act-2',
      activity_version_id: 'av-2',
      activity_type: 'true_false',
      difficulty: 'easy',
      bloom_level: 'remember',
      prompt: 'Julgue a afirmação:',
      instruction: '',
      content_payload: { statement: 'Correlação sempre implica causalidade.' },
      competency_id: null,
      position: 1,
    };

    render(
      <ExerciseShell
        activity={activity}
        submitting={false}
        result={null}
        onSubmit={onSubmit}
        onNext={vi.fn()}
      />,
    );

    await user.click(screen.getByRole('button', { name: /falso/i }));
    await user.click(screen.getByRole('button', { name: /verificar resposta/i }));
    expect(onSubmit).toHaveBeenCalledWith({ value: false });
  });

  it('renders flashcard self-assessment and submits rating', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    const activity: StudentActivity = {
      id: 'act-3',
      activity_version_id: 'av-3',
      activity_type: 'flashcard',
      difficulty: 'easy',
      bloom_level: 'remember',
      prompt: 'Revise o conceito:',
      instruction: '',
      content_payload: { front: 'Grupo controle', hint: 'Referência' },
      competency_id: null,
      position: 2,
    };

    render(
      <ExerciseShell
        activity={activity}
        submitting={false}
        result={null}
        onSubmit={onSubmit}
        onNext={vi.fn()}
      />,
    );

    await user.click(screen.getByRole('button', { name: /ver dica/i }));
    expect(screen.getByText(/referência/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /^bom$/i }));
    await user.click(screen.getByRole('button', { name: /verificar resposta/i }));
    expect(onSubmit).toHaveBeenCalledWith({ rating: 'good' });
  });

  it('supports accessible ordering with up/down controls', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    const activity: StudentActivity = {
      id: 'act-4',
      activity_version_id: 'av-4',
      activity_type: 'ordering',
      difficulty: 'medium',
      bloom_level: 'apply',
      prompt: 'Ordene as etapas:',
      instruction: '',
      content_payload: {
        items: [
          { id: 'i2', text: 'Hipótese' },
          { id: 'i1', text: 'Observação' },
        ],
      },
      competency_id: null,
      position: 3,
    };

    render(
      <ExerciseShell
        activity={activity}
        submitting={false}
        result={null}
        onSubmit={onSubmit}
        onNext={vi.fn()}
      />,
    );

    await user.click(screen.getByRole('button', { name: /mover observação para cima/i }));
    await user.click(screen.getByRole('button', { name: /verificar resposta/i }));
    expect(onSubmit).toHaveBeenCalledWith({ ordered_ids: ['i1', 'i2'] });
  });
});

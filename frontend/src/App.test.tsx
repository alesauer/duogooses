import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { SkillMastery } from '@/components/learning-ui/GamificationWidgets';
import { AuthPage } from '@/features/auth/AuthPage';

describe('AuthPage & Design System', () => {
  it('renders login and registration tabs on AuthPage', () => {
    render(
      <MemoryRouter>
        <AuthPage />
      </MemoryRouter>,
    );
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/DuoGooses/i);
    expect(screen.getByRole('button', { name: /entrar na plataforma/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /criar conta/i })).toBeInTheDocument();
  });

  it('explicitly presents Mastery separated from XP', () => {
    render(
      <SkillMastery
        items={[
          {
            competency_id: 'c1',
            code: 'EST-01',
            name: 'Tendência Central',
            bloom_level: 'understand',
            mastery_score: 0.72,
            mastery_pct: 72,
            stage: 'proficient',
            evidence_count: 4,
            consecutive_correct: 2,
            last_practiced_at: null,
          },
        ]}
      />,
    );
    expect(screen.getByText(/separado de xp/i)).toBeInTheDocument();
    expect(screen.getByText(/EST-01 — Tendência Central/i)).toBeInTheDocument();
    expect(screen.getByText('72%')).toBeInTheDocument();
  });
});

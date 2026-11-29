import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';

import type { LessonDraft } from '@/features/builder/LessonEditorPane';
import { PropertiesPanel } from '@/features/builder/PropertiesPanel';
import { StudioCatalogView } from '@/features/builder/StudioCatalogView';
import { SubjectManagerView } from '@/features/builder/SubjectManagerView';
import type {
  StudioCatalog,
  StudioLessonDetail,
  StudioSubjectTree,
} from '@/features/builder/studioTypes';

vi.mock('@/api/endpoints', () => ({
  api: {
    builderListTeachers: vi.fn().mockResolvedValue({ items: [] }),
    builderGetSubjectTeachers: vi.fn().mockResolvedValue({ items: [] }),
  },
}));

const mockTree: StudioSubjectTree = {
  id: 'subj-1',
  organization_id: null,
  code: 'MET101',
  slug: 'met101',
  title: 'Metodologia Científica',
  description: 'Introdução ao método científico',
  icon: 'book',
  accent_color: '#58CC02',
  license_type: 'cc-by',
  status: 'draft',
  degree_program_id: 'prog-1',
  is_reusable: false,
  review_note: '',
  published_at: null,
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
  competencies: [
    { id: 'comp-1', code: 'C1', name: 'Método', description: '', bloom_level: 'understand' },
  ],
  units: [
    {
      id: 'unit-1',
      subject_id: 'subj-1',
      title: 'Unidade 1 — Fundamentos',
      description: '',
      position: 0,
      status: 'published',
      learning_paths: [],
      modules: [
        {
          id: 'mod-1',
          subject_id: 'subj-1',
          unit_id: 'unit-1',
          learning_path_id: null,
          title: 'Módulo 1 — Introdução',
          description: '',
          position: 0,
          status: 'published',
          lessons: [
            {
              id: 'les-1',
              module_id: 'mod-1',
              title: 'O que é ciência',
              summary: 'Conceito inicial',
              estimated_minutes: 10,
              position: 0,
              status: 'published',
              version_number: 1,
              ai_generated: false,
              difficulty: 'easy',
              availability: 'available',
              activity_count: 2,
              has_content: true,
              has_objective: true,
              has_unpublished_changes: false,
              updated_at: '2026-01-01T00:00:00Z',
            },
          ],
        },
      ],
    },
  ],
  modules: [
    {
      id: 'mod-direct',
      subject_id: 'subj-1',
      unit_id: null,
      learning_path_id: null,
      title: 'Módulo Direto — Conceitos Complementares',
      description: '',
      position: 0,
      status: 'published',
      lessons: [
        {
          id: 'les-2',
          module_id: 'mod-direct',
          title: 'Conhecimento Empírico',
          summary: '',
          estimated_minutes: 8,
          position: 0,
          status: 'draft',
          version_number: 0,
          ai_generated: false,
          difficulty: 'medium',
          availability: 'available',
          activity_count: 0,
          has_content: false,
          has_objective: false,
          has_unpublished_changes: false,
          updated_at: '2026-01-01T00:00:00Z',
        },
      ],
    },
  ],
  trails: [],
};

const mockCatalog: StudioCatalog = {
  degree_programs: [
    {
      id: 'prog-1',
      organization_id: null,
      title: 'Ciência da Computação',
      code: 'CC',
      description: 'Bacharelado',
      status: 'published',
      subject_count: 1,
    },
  ],
  subjects: [
    {
      ...mockTree,
      unit_count: 1,
      module_count: 2,
      lesson_count: 2,
      published_lesson_count: 1,
      activity_count: 2,
      trail_count: 1,
      student_count: 12,
    },
  ],
};

const mockLesson: StudioLessonDetail = {
  id: 'les-1',
  module_id: 'mod-1',
  title: 'O que é ciência',
  summary: 'Conceito inicial',
  objective: 'Entender ciência',
  content_html: '<p>Conteúdo</p>',
  estimated_minutes: 10,
  position: 0,
  status: 'draft',
  version_number: 1,
  review_note: '',
  published_version_id: null,
  has_unpublished_changes: false,
  published_at: null,
  updated_at: '2026-01-01T00:00:00Z',
  ai_generated: false,
  difficulty: 'easy',
  xp_reward: 25,
  availability: 'available',
  available_from: null,
  learning_objectives: ['Entender ciência'],
  prerequisite_ids: [],
  competency_ids: ['comp-1'],
  activities: [],
};

const mockDraft: LessonDraft = {
  title: 'O que é ciência',
  summary: 'Conceito inicial',
  objective: 'Entender ciência',
  content_html: '<p>Conteúdo</p>',
  estimated_minutes: 10,
  difficulty: 'easy',
  xp_reward: 25,
  availability: 'available',
  available_from: null,
  learning_objectives: ['Entender ciência'],
  prerequisite_ids: [],
  competency_ids: ['comp-1'],
};

describe('StudioCatalogView (Ambiente 1 — Meu Studio)', () => {
  it('renders subject cards with counters and opens the selected subject', () => {
    const onOpenSubject = vi.fn();
    render(
      <StudioCatalogView
        catalog={mockCatalog}
        canPublish
        onOpenSubject={onOpenSubject}
        onRefresh={vi.fn()}
        onNotify={vi.fn()}
      />,
    );

    expect(screen.getByText('Meu Studio')).toBeInTheDocument();
    expect(screen.getByText('Metodologia Científica')).toBeInTheDocument();
    expect(screen.getByText('12')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /abrir studio/i }));
    expect(onOpenSubject).toHaveBeenCalledWith('subj-1', 'manager');
  });
});

describe('SubjectManagerView (Ambiente 2 — Gerenciador Flexível)', () => {
  it('renders both optional units and direct root modules, and opens lessons on click', () => {
    const onOpenLesson = vi.fn();
    render(
      <SubjectManagerView
        tree={mockTree}
        onOpenLesson={onOpenLesson}
        onPreviewLesson={vi.fn()}
        onCreateUnit={vi.fn()}
        onCreateModule={vi.fn()}
        onCreateLesson={vi.fn()}
        onRename={vi.fn()}
        onDuplicate={vi.fn()}
        onMove={vi.fn()}
        onDelete={vi.fn()}
        onReorder={vi.fn()}
      />,
    );

    expect(screen.getByText('Unidade 1 — Fundamentos')).toBeInTheDocument();
    expect(screen.getByText('Módulo Direto — Conceitos Complementares')).toBeInTheDocument();
    expect(screen.getByText('O que é ciência')).toBeInTheDocument();
    expect(screen.getByText('Conhecimento Empírico')).toBeInTheDocument();

    fireEvent.click(screen.getByText('O que é ciência'));
    expect(onOpenLesson).toHaveBeenCalledWith('les-1');
  });
});

describe('PropertiesPanel', () => {
  it('shows lesson properties and calls onDraftChange when edited', () => {
    const onDraftChange = vi.fn();
    render(
      <PropertiesPanel
        tree={mockTree}
        selected={{ kind: 'lesson', id: 'les-1' }}
        lesson={mockLesson}
        draft={mockDraft}
        onDraftChange={onDraftChange}
        onRenameContainer={vi.fn()}
        onClose={vi.fn()}
      />,
    );

    const titleInput = screen.getByDisplayValue('O que é ciência');
    fireEvent.change(titleInput, { target: { value: 'O que é método científico' } });
    expect(onDraftChange).toHaveBeenCalledWith({ title: 'O que é método científico' });
  });
});

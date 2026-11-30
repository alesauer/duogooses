import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { api } from '@/api/endpoints';
import { LearningPath } from '@/components/learning-ui/LearningPath';
import { MathText } from '@/components/MathText';
import { CourseDetailView } from '@/features/builder/CourseDetailView';
import { CoursesCatalogView } from '@/features/builder/CoursesCatalogView';
import type { LessonDraft } from '@/features/builder/LessonEditorPane';
import { PropertiesPanel } from '@/features/builder/PropertiesPanel';
import { RichTextEditor } from '@/features/builder/RichTextEditor';
import { SubjectManagerView } from '@/features/builder/SubjectManagerView';
import { SubjectTrailsInfoView } from '@/features/builder/SubjectTrailsInfoView';
import type {
  StudioCatalog,
  StudioLessonDetail,
  StudioSubjectTree,
} from '@/features/builder/studioTypes';

vi.mock('@/api/endpoints', () => ({
  api: {
    listOrganizations: vi.fn().mockResolvedValue({ items: [] }),
    builderListTeachers: vi.fn().mockResolvedValue({ items: [] }),
    builderGetSubjectTeachers: vi.fn().mockResolvedValue({ items: [] }),
    builderDeleteDegreeProgram: vi.fn().mockResolvedValue({ message: 'Curso removido.' }),
    builderUpdateDegreeProgram: vi.fn().mockResolvedValue({}),
    builderGetSubjectReferencedTrails: vi.fn().mockResolvedValue({
      subject_id: 'subj-1',
      items: [
        {
          id: 'tr-1',
          organization_id: null,
          degree_program_id: 'prog-1',
          subject_id: null,
          unit_id: null,
          title: 'Trilha de Nivelamento',
          description: 'Trilha introdutória do curso',
          image_url: '',
          objective: '',
          target_audience: 'Calouros',
          difficulty: 'easy',
          position: 0,
          status: 'published',
          item_count: 2,
          subject_count: 1,
          module_count: 1,
          lesson_count: 2,
          estimated_minutes: 18,
          items: [],
          updated_at: '2026-01-01T00:00:00Z',
        },
      ],
    }),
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
      title: 'Sistemas de Informação',
      code: 'SI',
      description: 'Bacharelado em Sistemas de Informação',
      status: 'published',
      subject_count: 1,
      module_count: 2,
      lesson_count: 2,
      published_lesson_count: 1,
      trail_count: 1,
      student_count: 12,
      teachers: [],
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
      teachers: [{ id: 't-1', full_name: 'Prof. Ada Lovelace', email: 'ada@uni.edu' }],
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

describe('CoursesCatalogView (Nível 1 — Meu Studio exclusivo de cursos)', () => {
  it('renders ONLY courses, never mixes disciplines on landing page, and opens a course', () => {
    const onOpenCourse = vi.fn();
    render(
      <CoursesCatalogView
        catalog={mockCatalog}
        canPublish
        onOpenCourse={onOpenCourse}
        onRefresh={vi.fn()}
        onNotify={vi.fn()}
      />,
    );

    expect(screen.getByText('Meu Studio')).toBeInTheDocument();
    expect(screen.getByText('Sistemas de Informação')).toBeInTheDocument();
    expect(screen.queryByText('Metodologia Científica')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /abrir curso/i }));
    expect(onOpenCourse).toHaveBeenCalledWith('prog-1');
  });

  it('renders friendly empty state without disciplines when no courses exist', () => {
    render(
      <CoursesCatalogView
        catalog={{ degree_programs: [], subjects: mockCatalog.subjects }}
        canPublish
        onOpenCourse={vi.fn()}
        onRefresh={vi.fn()}
        onNotify={vi.fn()}
      />,
    );

    expect(screen.getByText('Comece criando seu primeiro curso.')).toBeInTheDocument();
    expect(screen.queryByText('Metodologia Científica')).not.toBeInTheDocument();
  });
});

describe('CourseDetailView (Nível 2 — Gerenciamento do Curso com 5 abas)', () => {
  it('renders course tabs, disciplines inside the course, and opens the subject Studio', () => {
    const onOpenSubject = vi.fn();
    render(
      <CourseDetailView
        course={mockCatalog.degree_programs[0]}
        subjects={mockCatalog.subjects}
        activeTab="disciplines"
        canPublish
        onTabChange={vi.fn()}
        onBackToStudio={vi.fn()}
        onOpenSubject={onOpenSubject}
        onRefresh={vi.fn()}
        onNotify={vi.fn()}
      />,
    );

    expect(screen.getByText('Visão Geral')).toBeInTheDocument();
    expect(screen.getByText('Disciplinas')).toBeInTheDocument();
    expect(screen.getByText('Trilhas de Aprendizagem')).toBeInTheDocument();
    expect(screen.getByText('Professores')).toBeInTheDocument();
    expect(screen.getByText('Configurações')).toBeInTheDocument();
    expect(screen.getByText('Metodologia Científica')).toBeInTheDocument();
    expect(screen.getByText(/Prof\. Ada Lovelace/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /abrir studio/i }));
    expect(onOpenSubject).toHaveBeenCalledWith('subj-1', 'manager');
  });
});

describe('SubjectManagerView (Nível 3 — Gerenciador Flexível)', () => {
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

describe('Studio Refinements (Counters, Numbering, Module Metrics & Informative Trails)', () => {
  it('computes mutually exclusive course counters (Todos === Publicados + Rascunhos + Arquivados)', () => {
    const multiCatalog: StudioCatalog = {
      degree_programs: [
        { ...mockCatalog.degree_programs[0], id: 'p1', title: 'Curso Publicado', status: 'published' },
        { ...mockCatalog.degree_programs[0], id: 'p2', title: 'Curso Rascunho', status: 'draft' },
        { ...mockCatalog.degree_programs[0], id: 'p3', title: 'Curso Arquivado', status: 'archived' },
      ],
      subjects: [],
    };
    render(
      <CoursesCatalogView
        catalog={multiCatalog}
        canPublish
        onOpenCourse={vi.fn()}
        onRefresh={vi.fn()}
        onNotify={vi.fn()}
      />,
    );

    expect(screen.getByRole('button', { name: /Todos \(3\)/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Publicados \(1\)/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Rascunhos \(1\)/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Arquivados \(1\)/i })).toBeInTheDocument();
  });

  it('displays zero-padded numbering (Módulo 01 / 001) and enriched duration/completion metrics', () => {
    render(
      <SubjectManagerView
        tree={mockTree}
        onOpenLesson={vi.fn()}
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

    expect(screen.getAllByText('Módulo 01').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('001').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('100% completo')).toBeInTheDocument();
    expect(screen.getByText('10 min')).toBeInTheDocument();
  });

  it('shows read-only referenced trails inside discipline Studio and navigates to Course Trails', async () => {
    const onGoToCourseTrails = vi.fn();
    render(
      <SubjectTrailsInfoView
        subjectId="subj-1"
        subjectTitle="Metodologia Científica"
        courseName="Sistemas de Informação"
        onGoToCourseTrails={onGoToCourseTrails}
      />,
    );

    expect(await screen.findByText('Trilha de Nivelamento')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /administrar trilhas no curso/i }));
    expect(onGoToCourseTrails).toHaveBeenCalledTimes(1);
  });

  it('deletes an archived course with subjects permanently (never looping back to draft)', async () => {
    const onRefresh = vi.fn().mockResolvedValue(undefined);
    const archivedCatalog: StudioCatalog = {
      degree_programs: [
        {
          ...mockCatalog.degree_programs[0],
          id: 'prog-arch',
          title: 'Curso Arquivado com Disciplina',
          status: 'archived',
          subject_count: 2,
        },
      ],
      subjects: [],
    };

    render(
      <CoursesCatalogView
        catalog={archivedCatalog}
        canPublish
        onOpenCourse={vi.fn()}
        onRefresh={onRefresh}
        onNotify={vi.fn()}
      />,
    );

    // Open dropdown menu -> Excluir curso
    const user = userEvent.setup();
    const menuTrigger = screen.getByRole('button', {
      name: /Ações do curso Curso Arquivado com Disciplina/i,
    });
    await user.click(menuTrigger);
    await user.click(await screen.findByText('Excluir curso'));

    // Must NOT show "Arquivar curso" (course is already archived)
    expect(screen.queryByRole('button', { name: /^Arquivar curso$/i })).not.toBeInTheDocument();

    // Cascade delete button starts disabled until explicit confirmation checkbox is checked
    const deleteBtn = screen.getByRole('button', { name: /Excluir definitivamente/i });
    expect(deleteBtn).toBeDisabled();

    const checkbox = screen.getByRole('checkbox');
    await user.click(checkbox);
    expect(deleteBtn).not.toBeDisabled();

    await user.click(deleteBtn);
    expect(api.builderDeleteDegreeProgram).toHaveBeenCalledWith('prog-arch', { force: true });
    expect(api.builderUpdateDegreeProgram).not.toHaveBeenCalled();
  });

  it('RichTextEditor toolbar, + Bloco menu, code block, callout, and table controls emit real HTML', async () => {
    const user = userEvent.setup();
    let latestHtml = '<p>Texto inicial</p>';
    const onChange = vi.fn((html: string) => {
      latestHtml = html;
    });

    render(<RichTextEditor value={latestHtml} onChange={onChange} />);

    // Toggle Heading 2 via toolbar
    await user.click(screen.getByRole('button', { name: 'Título H2' }));
    expect(latestHtml).toContain('<h2>');

    // Toggle Code Block via toolbar -> contextual language bar must appear
    await user.click(screen.getByRole('button', { name: 'Bloco de código' }));
    expect(latestHtml).toContain('<pre>');
    expect(screen.getByLabelText('Linguagem do bloco de código')).toBeInTheDocument();

    // Open "+ Bloco" menu and insert Callout
    await user.click(screen.getByRole('button', { name: 'Inserir bloco' }));
    await user.click(await screen.findByText('Destaque / Callout'));
    await new Promise((r) => setTimeout(r, 60));
    expect(latestHtml).toContain('<blockquote>');
    expect(latestHtml).toContain('Ponto-chave');

    // Open "+ Bloco" menu and insert Table 3x3 -> table bar must appear
    await user.click(screen.getByRole('button', { name: 'Inserir bloco' }));
    await user.click(await screen.findByText('Tabela 3×3'));
    await new Promise((r) => setTimeout(r, 60));
    expect(latestHtml).toContain('<table');
    expect(await screen.findByText('+ Linha')).toBeInTheDocument();
  });

  it('RichTextEditor HTML mode converts pasted HTML safely to visual blocks and strips scripts', async () => {
    const user = userEvent.setup();
    let latestHtml = '<p>Base</p>';
    const onChange = vi.fn((html: string) => {
      latestHtml = html;
    });

    render(<RichTextEditor value={latestHtml} onChange={onChange} />);

    // Switch to HTML mode
    await user.click(screen.getByRole('button', { name: /^HTML$/i }));
    const textarea = screen.getByLabelText('Código HTML da lição');
    fireEvent.change(textarea, {
      target: {
        value:
          '<script>alert(1)</script><h2>Seção Convertida</h2><p>Parágrafo com <strong>destaque</strong></p><ul><li>Item A</li></ul>',
      },
    });

    // Convert back to Visual
    await user.click(screen.getByRole('button', { name: /Converter para Visual/i }));
    expect(latestHtml).toContain('<h2>Seção Convertida</h2>');
    expect(latestHtml).toContain('<strong>destaque</strong>');
    expect(latestHtml).toContain('<li>');
    expect(latestHtml).not.toContain('<script>');
  });

  it('MathText asHtml preserves HTML tables and currency R$ values while rendering KaTeX math', () => {
    const htmlWithCurrencyAndMath =
      '<h1>Pix na Prática</h1><p>Transferir R$ 0,00 ou R$ 50,00.</p><table><tbody><tr><td><p>Tenta transferir R$ 500,00 tendo apenas R$ 100,00 na conta.</p></td></tr></tbody></table><p>Fórmula: $x^2 + 1$</p><pre><code>echo $HOME and $USER</code></pre>';

    const { container } = render(<MathText text={htmlWithCurrencyAndMath} asHtml />);

    // Real HTML structure must be rendered as DOM nodes (never leaked as raw HTML text!)
    expect(container.querySelector('h1')?.textContent).toBe('Pix na Prática');
    expect(container.querySelector('table')).toBeInTheDocument();
    expect(container.textContent).toContain('R$ 0,00');
    expect(container.textContent).toContain('R$ 50,00');
    expect(container.textContent).toContain('R$ 500,00');
    expect(container.textContent).toContain('R$ 100,00');
    expect(container.textContent).not.toContain('<table>');
    expect(container.textContent).not.toContain('</td>');

    // KaTeX math still renders properly, while <code> variables ($HOME) are untouched
    expect(container.querySelector('.katex')).toBeInTheDocument();
    expect(container.querySelector('pre code')?.textContent).toContain('$HOME');
  });

  it('preserves trusted YouTube iframe embeds across HTML mode, Visual editor, and MathText while blocking untrusted iframes', async () => {
    const user = userEvent.setup();
    let latestHtml = '';
    const onChange = vi.fn((html: string) => {
      latestHtml = html;
    });

    render(<RichTextEditor value={latestHtml} onChange={onChange} />);

    await user.click(screen.getByRole('button', { name: /^HTML$/i }));
    const textarea = screen.getByLabelText('Código HTML da lição');
    fireEvent.change(textarea, {
      target: {
        value:
          '<h2>Aula em vídeo</h2><iframe width="560" height="315" src="https://www.youtube.com/embed/dQw4w9WgXcQ" title="YouTube video player" frameborder="0" allowfullscreen></iframe><iframe src="https://evil.example.com/hack"></iframe>',
      },
    });

    await user.click(screen.getByRole('button', { name: /Converter para Visual/i }));
    expect(latestHtml).toContain('https://www.youtube.com/embed/dQw4w9WgXcQ');
    expect(latestHtml).not.toContain('evil.example.com');

    const { container } = render(<MathText text={latestHtml} asHtml />);
    const iframes = container.querySelectorAll('iframe');
    expect(iframes.length).toBe(1);
    expect(iframes[0].getAttribute('src')).toBe('https://www.youtube.com/embed/dQw4w9WgXcQ');
  });

  it('allows picking preset illustrations/emojis beside a module and renders them beside lessons in LearningPath', async () => {
    const user = userEvent.setup();
    const onUpdateModuleVisual = vi.fn().mockResolvedValue(undefined);

    render(
      <SubjectManagerView
        tree={mockTree}
        onOpenLesson={vi.fn()}
        onPreviewLesson={vi.fn()}
        onCreateUnit={vi.fn()}
        onCreateModule={vi.fn()}
        onCreateLesson={vi.fn()}
        onRename={vi.fn()}
        onDuplicate={vi.fn()}
        onMove={vi.fn()}
        onDelete={vi.fn()}
        onReorder={vi.fn()}
        onUpdateModuleVisual={onUpdateModuleVisual}
      />,
    );

    await user.click(screen.getByRole('button', { name: /Visual do módulo Módulo 1 — Introdução/i }));
    await user.click(await screen.findByText('Ganso QA & Testes'));
    await user.click(screen.getByRole('button', { name: /Salvar visual do módulo/i }));

    expect(onUpdateModuleVisual).toHaveBeenCalledWith('mod-1', {
      emoji: '',
      illustration_key: 'goose-qa',
      image_url: '',
    });

    // Verify LearningPath renders module emoji/illustration beside the lesson nodes
    render(
      <LearningPath
        tree={{
          ...mockTree,
          units: [],
          modules: [
            {
              id: 'mod-vis',
              subject_id: 'subj-1',
              unit_id: null,
              learning_path_id: null,
              title: 'Módulo QA Prático',
              description: '',
              emoji: '🚀',
              illustration_key: '',
              image_url: '',
              position: 0,
              status: 'published',
              lessons: [
                {
                  id: 'les-vis',
                  module_id: 'mod-vis',
                  title: 'Lição 1',
                  summary: '',
                  objective: '',
                  estimated_minutes: 5,
                  position: 0,
                  version_number: 1,
                  published_version_id: 'v1',
                  activity_count: 1,
                },
              ],
            },
          ],
        }}
        progressMap={{}}
        recommendedLessonId="les-vis"
        downloadedIds={new Set()}
        onStartLesson={vi.fn()}
        onToggleDownload={vi.fn()}
      />,
    );

    expect(screen.getAllByText('🚀').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('Módulo QA Prático')).toBeInTheDocument();
  });
});

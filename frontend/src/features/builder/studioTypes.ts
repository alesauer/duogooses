import type {
  AuthorActivity,
  BloomLevel,
  Competency,
  DifficultyLevel,
  EditorialStatus,
  SubjectSummary,
} from '@/api/types';

export type LessonAvailability = 'available' | 'scheduled' | 'hidden';

export interface DegreeProgram {
  id: string;
  organization_id: string | null;
  title: string;
  code: string;
  description: string;
  status: EditorialStatus;
  created_at?: string;
  updated_at?: string;
}

export interface CatalogSubject extends SubjectSummary {
  lesson_count: number;
  published_lesson_count: number;
  activity_count: number;
}

export interface StudioCatalog {
  degree_programs: DegreeProgram[];
  subjects: CatalogSubject[];
}

export interface TeacherCandidate {
  id: string;
  full_name: string;
  email: string;
}

export interface StudioLessonSummary {
  id: string;
  module_id: string;
  title: string;
  summary: string;
  estimated_minutes: number;
  position: number;
  status: EditorialStatus;
  version_number: number;
  ai_generated: boolean;
  difficulty: DifficultyLevel;
  availability: LessonAvailability;
  activity_count: number;
  has_content: boolean;
  has_objective: boolean;
  has_unpublished_changes: boolean;
  updated_at: string;
}

export interface StudioModule {
  id: string;
  learning_path_id: string;
  title: string;
  description: string;
  position: number;
  status: string;
  lessons: StudioLessonSummary[];
}

export interface StudioLearningPath {
  id: string;
  unit_id: string;
  subject_id: string;
  title: string;
  description: string;
  position: number;
  status: string;
  modules: StudioModule[];
}

export interface StudioUnit {
  id: string;
  subject_id: string;
  title: string;
  description: string;
  position: number;
  status: string;
  learning_paths: StudioLearningPath[];
}

export interface StudioSubjectTree extends SubjectSummary {
  competencies: Competency[];
  units: StudioUnit[];
}

export interface StudioLessonDetail {
  id: string;
  module_id: string;
  title: string;
  summary: string;
  objective: string;
  content_html: string;
  estimated_minutes: number;
  position: number;
  status: EditorialStatus;
  review_note: string;
  version_number: number;
  published_version_id: string | null;
  ai_generated: boolean;
  difficulty: DifficultyLevel;
  xp_reward: number | null;
  availability: LessonAvailability;
  available_from: string | null;
  learning_objectives: string[];
  prerequisite_ids: string[];
  competency_ids: string[];
  has_unpublished_changes: boolean;
  published_at: string | null;
  updated_at: string;
  activities: Array<AuthorActivity & { xp_reward?: number | null }>;
}

export type SelectedNode =
  | { kind: 'subject'; id: string }
  | { kind: 'unit'; id: string }
  | { kind: 'learning_path'; id: string }
  | { kind: 'module'; id: string }
  | { kind: 'lesson'; id: string }
  | { kind: 'activity'; id: string; lessonId: string };

export type SaveStatus = 'idle' | 'dirty' | 'saving' | 'saved' | 'error';

export type LessonTab = 'content' | 'activities' | 'settings' | 'competencies' | 'preview';

export interface CompetencyDraft {
  subject_id: string;
  code: string;
  name: string;
  bloom_level: BloomLevel;
}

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
  image_url?: string;
  status: EditorialStatus;
  subject_count?: number;
  published_subject_count?: number;
  draft_subject_count?: number;
  archived_subject_count?: number;
  module_count?: number;
  lesson_count?: number;
  published_lesson_count?: number;
  trail_count?: number;
  student_count?: number;
  teachers?: TeacherCandidate[];
  created_at?: string;
  updated_at?: string;
}

export interface CatalogSubject extends SubjectSummary {
  unit_count?: number;
  module_count?: number;
  lesson_count: number;
  published_lesson_count: number;
  activity_count: number;
  trail_count?: number;
  student_count?: number;
  teachers?: TeacherCandidate[];
}

export interface CourseContentOptions {
  degree_program_id: string;
  subjects: Array<{
    subject_id: string;
    subject_title: string;
    subject_code: string;
    modules: Array<{
      id: string;
      title: string;
      unit_title: string | null;
      lessons: Array<{
        id: string;
        title: string;
        status: string;
        estimated_minutes: number;
      }>;
    }>;
  }>;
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
  trail_count?: number;
  updated_at: string;
}

export interface StudioModule {
  id: string;
  subject_id?: string;
  unit_id?: string | null;
  learning_path_id: string | null;
  title: string;
  description: string;
  emoji?: string;
  illustration_key?: string;
  image_url?: string;
  position: number;
  status: string;
  lessons: StudioLessonSummary[];
}

export interface StudioLearningPath {
  id: string;
  unit_id: string | null;
  subject_id: string | null;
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
  modules?: StudioModule[];
  learning_paths: StudioLearningPath[];
}

export interface StudioTrailItem {
  id: string;
  item_type: 'module' | 'lesson';
  target_id: string;
  subject_id?: string | null;
  subject_title?: string | null;
  title: string;
  description: string;
  status: string;
  position: number;
  unit_title?: string | null;
  module_title?: string | null;
  lesson_count?: number;
  published_lesson_count?: number;
  estimated_minutes?: number;
  activity_count?: number;
}

export interface StudioTrailSummary {
  id: string;
  degree_program_id?: string | null;
  subject_id: string | null;
  title: string;
  description: string;
  image_url: string;
  objective: string;
  target_audience: string;
  difficulty: DifficultyLevel;
  status: EditorialStatus;
  position: number;
  item_count: number;
  subject_count?: number;
  module_count?: number;
  lesson_count?: number;
  estimated_minutes?: number;
  created_at?: string;
  updated_at?: string;
}

export interface StudioTrailDetail extends StudioTrailSummary {
  items: StudioTrailItem[];
}

export interface StudioSubjectTree extends SubjectSummary {
  competencies: Competency[];
  units: StudioUnit[];
  modules?: StudioModule[];
  trails?: StudioTrailSummary[];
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

export type SaveStatus =
  | 'idle'
  | 'dirty'
  | 'saving'
  | 'saved'
  | 'reconnecting'
  | 'conflict'
  | 'error';

export type LessonTab = 'content' | 'activities' | 'settings' | 'competencies' | 'preview';

export interface CompetencyDraft {
  subject_id: string;
  code: string;
  name: string;
  bloom_level: BloomLevel;
}

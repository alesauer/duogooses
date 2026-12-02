export type RoleSlug = 'platform_admin' | 'org_admin' | 'teacher' | 'student';
export type ActivityType =
  | 'multiple_choice'
  | 'true_false'
  | 'matching'
  | 'ordering'
  | 'flashcard'
  | 'fill_blank';
export type DifficultyLevel = 'easy' | 'medium' | 'hard';
export type BloomLevel = 'remember' | 'understand' | 'apply' | 'analyze' | 'evaluate' | 'create';
export type EditorialStatus = 'draft' | 'in_review' | 'approved' | 'published' | 'archived';

export interface UserPreferences {
  reduced_motion: boolean;
  sound_effects: boolean;
  email_reminders: boolean;
  show_leaderboard: boolean;
  offline_wifi_only: boolean;
}

export interface UserOrgMembership {
  organization_id: string;
  role: string;
  status: string;
}

export interface UserProfile {
  id: string;
  email: string;
  full_name: string;
  avatar_url: string | null;
  timezone: string;
  daily_goal_xp: number;
  preferences: UserPreferences;
  roles: RoleSlug[];
  organizations: UserOrgMembership[];
  is_active: boolean;
  created_at: string;
}

export interface AuthResponse {
  access_token: string;
  token_type: string;
  csrf_token: string;
  user: UserProfile;
}

export interface Organization {
  id: string;
  name: string;
  slug: string;
  description: string;
  timezone: string;
  is_active: boolean;
  created_at: string;
}

export interface ClassRoom {
  id: string;
  organization_id: string;
  name: string;
  code: string;
  term: string;
  teacher_id: string | null;
  is_active: boolean;
  student_count: number;
  created_at: string;
}

export interface SubjectSummary {
  id: string;
  organization_id: string | null;
  degree_program_id: string | null;
  title: string;
  slug: string;
  code: string;
  description: string;
  icon: string;
  accent_color: string;
  image_url?: string;
  license_type: string;
  is_reusable: boolean;
  status: EditorialStatus;
  review_note: string;
  published_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface Competency {
  id: string;
  code: string;
  name: string;
  description: string;
  bloom_level: BloomLevel;
}

export interface ChoiceOption {
  id: string;
  text: string;
}

export interface PairItem {
  id: string;
  text: string;
}

export interface BlankSpec {
  id: string;
  placeholder: string;
}

export interface StudentActivity {
  id: string;
  activity_version_id: string | null;
  activity_type: ActivityType;
  difficulty: DifficultyLevel;
  bloom_level: BloomLevel;
  prompt: string;
  instruction: string;
  content_payload: Record<string, unknown>;
  competency_id: string | null;
  position: number;
}

export interface AuthorActivity extends StudentActivity {
  lesson_id: string;
  answer_key: Record<string, unknown>;
  explanation: string;
  ai_generated: boolean;
  updated_at: string;
}

export interface StudentLessonNode {
  id: string;
  module_id: string;
  title: string;
  summary: string;
  objective: string;
  estimated_minutes: number;
  position: number;
  version_number: number;
  published_version_id: string | null;
  activity_count?: number;
}

export interface AuthorLesson extends StudentLessonNode {
  content_html: string;
  status: EditorialStatus;
  review_note: string;
  ai_generated: boolean;
  published_at: string | null;
  updated_at: string;
  activities: AuthorActivity[];
}

export interface TreeModule<TLesson> {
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
  lessons: TLesson[];
}

export interface TreeLearningPath<TLesson> {
  id: string;
  unit_id: string | null;
  subject_id: string | null;
  title: string;
  description: string;
  position: number;
  status: string;
  modules: TreeModule<TLesson>[];
}

export interface TreeUnit<TLesson> {
  id: string;
  subject_id: string;
  title: string;
  description: string;
  position: number;
  status: string;
  modules?: TreeModule<TLesson>[];
  learning_paths: TreeLearningPath<TLesson>[];
}

export interface StudentTrailSummary {
  id: string;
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
}

export interface StudentTrailItem {
  id: string;
  item_type: 'module' | 'lesson';
  position: number;
  module?: {
    id: string;
    title: string;
    description: string;
    position: number;
    lessons: StudentLessonNode[];
  };
  lesson?: StudentLessonNode;
}

export interface StudentTrailDetail extends StudentTrailSummary {
  items: StudentTrailItem[];
}

export interface SubjectTree<TLesson = StudentLessonNode> extends SubjectSummary {
  competencies: Competency[];
  units: TreeUnit<TLesson>[];
  modules?: TreeModule<TLesson>[];
  trails?: StudentTrailSummary[];
}

export interface StudentLessonPayload {
  id: string;
  module_id: string;
  lesson_version_id: string | null;
  version_number: number;
  title: string;
  summary: string;
  objective: string;
  content_html: string;
  estimated_minutes: number;
  preview: boolean;
  activities: StudentActivity[];
}

export interface LessonSession {
  id: string;
  lesson_id: string;
  lesson_version_id: string;
  status: string;
  current_activity_index: number;
  correct_count: number;
  total_activities: number;
  score_pct: number;
  started_at: string;
  completed_at: string | null;
}

export interface StartSessionResponse {
  session: LessonSession;
  resumed: boolean;
  answered_activity_version_ids: string[];
  lesson: StudentLessonPayload;
}

export interface AttemptResponse {
  attempt_id: string;
  activity_version_id: string;
  idempotent_replay: boolean;
  is_correct: boolean;
  score: number;
  feedback_message: string;
  correct_answer_summary: Record<string, unknown>;
  xp_awarded: number;
  mastery: {
    competency_id: string;
    mastery_score: number;
    stage: string;
    evidence_count: number;
  } | null;
  session: LessonSession | null;
}

export interface GamificationProfile {
  total_xp: number;
  level: {
    current: number;
    name: string;
    badge_icon: string;
    min_xp: number;
    next_level_xp: number | null;
    xp_to_next: number;
  };
  daily_goal: {
    target_xp: number;
    earned_today_xp: number;
    completed: boolean;
    timezone: string;
  };
  streak: {
    current: number;
    longest: number;
    active_today: boolean;
    freeze_tokens: number;
    last_active_date: string | null;
  };
  missions: Array<{
    id: string;
    slug: string;
    title: string;
    period: 'daily' | 'weekly';
    target_value: number;
    current_value: number;
    completed: boolean;
    xp_reward: number;
  }>;
  recent_xp: Array<{
    id: string;
    amount: number;
    source_type: string;
    created_at: string;
  }>;
}

export interface CompleteSessionResponse {
  session: LessonSession;
  already_completed: boolean;
  completion_bonus_xp: number;
  newly_unlocked_achievements: Array<{
    slug: string;
    title: string;
    xp_reward: number;
  }>;
  gamification: GamificationProfile;
}

export interface ProgressOverview {
  total_completed_lessons: number;
  next_recommended_lesson: {
    lesson_id: string;
    lesson_title: string;
    module_title: string;
    learning_path_id: string;
    learning_path_title: string;
    subject_id: string;
    subject_title: string;
    estimated_minutes: number;
  } | null;
  subjects: Array<{
    subject_id: string;
    title: string;
    code: string;
    accent_color: string;
    total_lessons: number;
    completed_lessons: number;
    progress_pct: number;
  }>;
  lessons: Record<
    string,
    {
      status: 'not_started' | 'in_progress' | 'completed';
      best_score_pct: number;
      completions_count: number;
      completed_at: string | null;
    }
  >;
}

export interface AchievementItem {
  id: string;
  slug: string;
  title: string;
  description: string;
  icon: string;
  xp_reward: number;
  criteria_type?: string;
  criteria_threshold?: number;
  condition_label?: string;
  current_progress?: number;
  unlocked: boolean;
  unlocked_at: string | null;
}

export interface ActiveSessionItem {
  id: string;
  user_agent: string;
  ip_address: string;
  created_at: string;
  expires_at: string;
  is_current: boolean;
}

export interface AuditLogItem {
  id: string;
  actor_user_id: string | null;
  actor_name?: string;
  actor_email?: string;
  organization_id: string | null;
  organization_name?: string;
  action: string;
  category?: string;
  resource_type: string;
  resource_id: string | null;
  metadata: Record<string, unknown>;
  ip_address?: string;
  created_at: string;
}

export interface AdminDashboardResponse {
  period_days: number;
  kpis: {
    total_users: number;
    active_users: number;
    suspended_users: number;
    invited_users: number;
    new_users_period: number;
    pending_invites: number;
    total_organizations: number;
    recent_organizations: number;
    total_courses: number;
    published_courses: number;
    total_subjects: number;
    published_subjects: number;
    total_lessons: number;
    published_lessons: number;
  };
  users_by_role: Array<{ role: RoleSlug; label: string; count: number }>;
  recent_activities: Array<{
    id: string;
    action: string;
    resource_type: string;
    resource_id: string | null;
    actor_name: string;
    created_at: string;
  }>;
  ai_status: {
    active_provider: string;
    active_model: string;
    configured_count: number;
    last_check_status: string;
  };
  integrations_status: Array<{
    provider: string;
    label: string;
    status: string;
  }>;
}

export interface AdminUserOrgMembership {
  organization_id: string;
  organization_name: string;
  role: 'org_admin' | 'teacher' | 'student';
  status: string;
}

export interface AdminUserRow {
  id: string;
  email: string;
  full_name: string;
  avatar_url: string | null;
  timezone: string;
  roles: RoleSlug[];
  effective_roles: RoleSlug[];
  organizations: AdminUserOrgMembership[];
  status: 'active' | 'suspended' | 'invited';
  is_active: boolean;
  has_pending_invite: boolean;
  last_login_at: string | null;
  created_at: string;
  invite_url?: string | null;
  invite_expires_at?: string | null;
}

export interface AdminUserDetail extends AdminUserRow {
  courses: Array<{ id: string; title: string; code: string; status: string }>;
  invites: Array<{
    id: string;
    status: string;
    expires_at: string;
    accepted_at: string | null;
    created_at: string;
  }>;
  activity_summary: {
    total_xp: number;
    completed_lessons: number;
  };
  audit_history: Array<{
    id: string;
    action: string;
    resource_type: string;
    metadata: Record<string, unknown>;
    created_at: string;
  }>;
}

export interface AdminOrganizationRow {
  id: string;
  name: string;
  trade_name: string;
  identifier: string;
  cnpj: string;
  slug: string;
  description: string;
  logo_url: string;
  contact_email: string;
  contact_phone: string;
  timezone: string;
  status: 'active' | 'suspended' | 'archived';
  is_active: boolean;
  settings: Record<string, unknown>;
  users_count?: number;
  courses_count?: number;
  created_at: string;
  updated_at: string;
}

export interface AdminOrganizationDetail {
  organization: AdminOrganizationRow;
  summary: {
    total_users: number;
    admins_count: number;
    teachers_count: number;
    students_count: number;
    pending_invites_count: number;
    courses_count: number;
    subjects_count: number;
    published_subjects_count: number;
    classes_count?: number;
    enrollments_count?: number;
    trails_count?: number;
  };
  users: Array<{
    user_id: string;
    full_name: string;
    email: string;
    role: string;
    status: string;
    membership_status: string;
    created_at: string;
  }>;
  admins: Array<{
    user_id: string;
    full_name: string;
    email: string;
    role: string;
    status: string;
    membership_status: string;
    created_at: string;
  }>;
  pending_invites: Array<{
    id: string;
    email: string;
    expires_at: string;
    created_at: string;
  }>;
  courses: Array<{
    id: string;
    title: string;
    code: string;
    status: string;
    created_at: string;
  }>;
  audit_logs: Array<{
    id: string;
    action: string;
    resource_type: string;
    resource_id: string | null;
    metadata: Record<string, unknown>;
    created_at: string;
  }>;
}

export interface AdminGamificationSettings {
  version: number;
  xp_easy: number;
  xp_medium: number;
  xp_hard: number;
  xp_lesson_complete: number;
  xp_accuracy_bonus: number;
  xp_streak_bonus: number;
  xp_daily_cap: number;
  anti_farming_cooldown_hours: number;
  default_timezone: string;
  streak_min_xp_per_day: number;
  streak_default_freezes: number;
  updated_at: string | null;
}

export interface AdminLevelDefinition {
  level: number;
  name: string;
  min_xp: number;
  description: string;
  badge_icon: string;
}

export interface AdminAchievementDefinition {
  id: string;
  slug: string;
  title: string;
  description: string;
  icon: string;
  criteria_type: 'lessons_completed' | 'streak_days' | 'total_xp' | 'perfect_lessons';
  criteria_threshold: number;
  xp_reward: number;
  is_active: boolean;
  display_order: number;
}

export interface AdminGamificationResponse {
  settings: AdminGamificationSettings;
  levels: AdminLevelDefinition[];
  achievements: AdminAchievementDefinition[];
}

export interface AdminPlatformSettingsResponse {
  general: {
    platform_name: string;
    logo_url: string;
    primary_color: string;
    institutional_info: string;
  };
  security: {
    password_min_length: number;
    session_max_days: number;
    allow_self_registration: boolean;
  };
  ai: {
    ai_daily_user_limit: number;
    ai_feature_routing: Record<string, string>;
  };
  learning: Record<string, unknown>;
  capabilities: Record<string, 'available' | 'in_development' | 'planned'>;
  updated_at: string | null;
}

export interface ResendDomainInfo {
  id: string;
  name: string;
  status: string;
  region: string;
}

export interface ResendIntegrationConfig {
  provider: 'resend';
  name: string;
  status: 'active' | 'configured' | 'not_configured';
  enabled: boolean;
  description: string;
  has_api_key: boolean;
  api_key_masked: string;
  from_name: string;
  from_email: string;
  reply_to: string;
  app_base_url: string;
  verified_domains: ResendDomainInfo[];
  last_validated_at: string | null;
  last_validation_ok: boolean | null;
  last_validation_message: string;
  updated_at: string | null;
}

export interface ResendValidateResponse {
  valid: boolean;
  scope: string;
  domains: ResendDomainInfo[];
  message: string;
  checked_at: string;
}

export interface AdminIntegrationsResponse {
  resend?: ResendIntegrationConfig;
  kiwify: {
    provider: string;
    name: string;
    status: string;
    description: string;
    architecture_flow: string[];
    supported_events: string[];
    webhook_endpoint_planned: string;
    mappings: Array<{
      id: string;
      external_product_id: string;
      external_product_name: string;
      degree_program_id: string | null;
      course_title: string;
      is_active: boolean;
    }>;
  };
  other_integrations: Array<{
    provider: string;
    name: string;
    status: string;
    description: string;
  }>;
}

export interface MasteryItem {
  competency_id: string;
  code: string;
  name: string;
  bloom_level: string;
  mastery_score: number;
  mastery_pct: number;
  stage: 'novice' | 'developing' | 'proficient' | 'mastered';
  evidence_count: number;
  consecutive_correct: number;
  last_practiced_at: string | null;
}

export interface DueReviewItem {
  review_item_id: string;
  due_at: string;
  interval_days: number;
  repetitions: number;
  activity: StudentActivity;
}

export interface OfflineLessonBundle {
  downloaded_at: string;
  subject_id: string;
  subject_title: string;
  lesson: StudentLessonPayload;
}

export interface QueuedOfflineEvent {
  client_event_id: string;
  user_id: string;
  event_type: 'attempt' | 'complete_session';
  activity_version_id?: string;
  lesson_session_id?: string;
  submitted_answer?: Record<string, unknown>;
  response_time_ms: number;
  created_at: string;
}

export interface SyncBatchResponse {
  summary: {
    accepted: number;
    duplicates: number;
    conflicts: number;
    rejected: number;
  };
  results: Array<{
    client_event_id: string;
    status: 'accepted' | 'duplicate' | 'conflict' | 'rejected';
    conflict_reason?: string;
    error_code?: string;
    error_message?: string;
    result?: Record<string, unknown>;
  }>;
  gamification: GamificationProfile;
}

export interface AIExplanationResponse {
  provider_mode: string;
  model: string;
  explanation: {
    summary: string;
    guided_steps: string[];
    study_tip: string;
  };
}

export type AIProviderSlug = 'openai' | 'gemini' | 'deepseek';
export type AIActiveProviderSlug = AIProviderSlug | 'local';

export interface AIProviderModelOption {
  id: string;
  label: string;
}

export interface AIProviderConfigItem {
  id: AIProviderSlug;
  label: string;
  default_model: string;
  models: AIProviderModelOption[];
  key_placeholder: string;
  docs_url: string;
  has_api_key: boolean;
  api_key_masked: string;
  selected_model: string;
  last_check_status: 'valid' | 'invalid' | 'unchecked';
  last_check_message: string;
  last_checked_at: string | null;
}

export interface AISettingsResponse {
  active_provider: AIActiveProviderSlug;
  active_model: string;
  providers: AIProviderConfigItem[];
  updated_at: string | null;
}

export interface AIValidateKeyResponse {
  validation: {
    valid: boolean;
    provider: AIProviderSlug;
    model: string;
    status_code: number | null;
    latency_ms: number;
    message: string;
    error_code: string | null;
    checked_at: string;
  };
  settings: AISettingsResponse;
}

export interface AnalyticsOverview {
  kpis: {
    subjects_count: number;
    lessons_count: number;
    active_learners_14d: number;
    attempts_14d: number;
    accuracy_pct_14d: number;
    completed_lessons_total: number;
    pending_review_count: number;
  };
  daily_trend: Array<{
    date: string;
    attempts: number;
    correct: number;
    accuracy_pct: number;
  }>;
  competency_mastery: Array<{
    competency_id: string;
    code: string;
    name: string;
    avg_mastery_pct: number;
    learners_count: number;
  }>;
  review_queue: Array<{
    lesson_id: string;
    title: string;
    status: string;
    updated_at: string;
  }>;
}

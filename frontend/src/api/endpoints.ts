import { apiFetch } from './client';
import type {
  AchievementItem,
  ActiveSessionItem,
  AdminAchievementDefinition,
  AdminDashboardResponse,
  AdminGamificationResponse,
  AdminGamificationSettings,
  AdminIntegrationsResponse,
  AdminLevelDefinition,
  AdminOrganizationDetail,
  AdminOrganizationRow,
  AdminPlatformSettingsResponse,
  AdminUserDetail,
  AdminUserRow,
  AIActiveProviderSlug,
  AIExplanationResponse,
  AIProviderSlug,
  AISettingsResponse,
  AIValidateKeyResponse,
  AnalyticsOverview,
  AuditLogItem,
  RoleSlug,
  AttemptResponse,
  AuthorActivity,
  AuthorLesson,
  AuthResponse,
  ClassRoom,
  CompleteSessionResponse,
  DueReviewItem,
  GamificationProfile,
  MasteryItem,
  OfflineLessonBundle,
  Organization,
  ProgressOverview,
  ResendIntegrationConfig,
  ResendValidateResponse,
  StartSessionResponse,
  StudentLessonNode,
  StudentLessonPayload,
  SubjectSummary,
  SubjectTree,
  SyncBatchResponse,
  UserPreferences,
  UserProfile,
} from './types';

export const api = {
  // Auth
  register: (body: { email: string; password: string; full_name: string; timezone?: string }) =>
    apiFetch<AuthResponse>('/auth/register', { method: 'POST', body, skipAuth: true }),
  login: (body: { email: string; password: string }) =>
    apiFetch<AuthResponse>('/auth/login', { method: 'POST', body, skipAuth: true }),
  refresh: () => apiFetch<AuthResponse>('/auth/refresh', { method: 'POST', body: {}, skipAuth: true }),
  logout: () => apiFetch<{ message: string }>('/auth/logout', { method: 'POST', body: {} }),
  forgotPassword: (email: string) =>
    apiFetch<{ message: string }>('/auth/password/forgot', {
      method: 'POST',
      body: { email },
      skipAuth: true,
    }),
  acceptInvite: (body: { token: string; new_password: string }) =>
    apiFetch<AuthResponse>('/auth/accept-invite', {
      method: 'POST',
      body,
      skipAuth: true,
    }),

  // User & LGPD
  getMe: () => apiFetch<UserProfile>('/users/me'),
  updateMe: (body: {
    full_name?: string;
    avatar_url?: string;
    timezone?: string;
    daily_goal_xp?: number;
  }) => apiFetch<UserProfile>('/users/me', { method: 'PATCH', body }),
  changeMyPassword: (body: { current_password: string; new_password: string }) =>
    apiFetch<{ message: string }>('/users/me/change-password', { method: 'POST', body }),
  listMySessions: () => apiFetch<{ items: ActiveSessionItem[] }>('/users/me/sessions'),
  revokeMySession: (sessionId: string) =>
    apiFetch<{ message: string }>(`/users/me/sessions/${sessionId}`, { method: 'DELETE' }),
  updatePreferences: (body: Partial<UserPreferences>) =>
    apiFetch<{ preferences: UserPreferences }>('/users/me/preferences', { method: 'PATCH', body }),
  exportMyData: () => apiFetch<Record<string, unknown>>('/users/me/export'),
  deleteMyAccount: (body?: { password?: string; confirmation_text?: string }) =>
    apiFetch<{ message: string }>('/users/me', { method: 'DELETE', ...(body ? { body } : {}) }),

  // Student Catalog & Learning Engine
  listSubjects: () => apiFetch<{ items: SubjectSummary[] }>('/subjects?per_page=50'),
  getSubjectTree: (subjectId: string) => apiFetch<SubjectTree<StudentLessonNode>>(`/subjects/${subjectId}`),
  getLesson: (lessonId: string, preview = false) =>
    apiFetch<StudentLessonPayload>(`/lessons/${lessonId}${preview ? '?preview=true' : ''}`),
  startLessonSession: (lessonId: string, forceNew = false) =>
    apiFetch<StartSessionResponse>('/lesson-sessions', {
      method: 'POST',
      body: { lesson_id: lessonId, force_new: forceNew },
    }),
  submitAttempt: (body: {
    activity_version_id: string;
    lesson_session_id?: string;
    submitted_answer: Record<string, unknown>;
    client_event_id?: string;
    response_time_ms?: number;
  }) => apiFetch<AttemptResponse>('/attempts', { method: 'POST', body }),
  completeLessonSession: (sessionId: string) =>
    apiFetch<CompleteSessionResponse>(`/lesson-sessions/${sessionId}/complete`, { method: 'POST' }),
  getMyProgress: () => apiFetch<ProgressOverview>('/progress/me'),

  // Gamification & Adaptive
  getMyGamification: () => apiFetch<GamificationProfile>('/gamification/me'),
  getMyAchievements: () => apiFetch<{ items: AchievementItem[] }>('/users/me/achievements'),
  getMyMastery: () => apiFetch<{ items: MasteryItem[] }>('/mastery/me'),
  getDueReviews: () => apiFetch<{ count: number; items: DueReviewItem[] }>('/reviews/due'),
  submitReview: (body: {
    review_item_id: string;
    submitted_answer: Record<string, unknown>;
    client_event_id?: string;
  }) => apiFetch<AttemptResponse>('/reviews/submit', { method: 'POST', body }),

  // Offline Sync
  downloadOfflineBundle: (lessonId: string) =>
    apiFetch<OfflineLessonBundle>(`/lessons/${lessonId}/offline-bundle`),
  syncOfflineBatch: (
    events: Array<{
      client_event_id: string;
      event_type: 'attempt' | 'complete_session';
      activity_version_id?: string;
      lesson_session_id?: string;
      submitted_answer?: Record<string, unknown>;
      response_time_ms: number;
    }>,
  ) => apiFetch<SyncBatchResponse>('/sync/batch', { method: 'POST', body: { events } }),

  // AI Tutor & Author Assistant
  explainErrorWithAI: (attemptId: string, studentQuestion = '') =>
    apiFetch<AIExplanationResponse>('/ai/explain-error', {
      method: 'POST',
      body: { attempt_id: attemptId, student_question: studentQuestion },
    }),
  suggestActivitiesWithAI: (body: {
    lesson_id: string;
    topic: string;
    activity_type: 'multiple_choice' | 'true_false' | 'flashcard';
    count: number;
    save_as_drafts: boolean;
  }) =>
    apiFetch<{
      provider_mode: string;
      model: string;
      requires_editorial_review: boolean;
      suggestions: Array<Record<string, unknown>>;
      saved_drafts: AuthorActivity[];
    }>('/ai/suggest-activities', { method: 'POST', body }),

  // Ganso IA — Platform Admin Configuration
  getAISettings: () => apiFetch<AISettingsResponse>('/ai/settings'),
  updateAISettings: (body: {
    provider: AIActiveProviderSlug;
    model?: string;
    api_key?: string;
    clear_api_key?: boolean;
  }) => apiFetch<AISettingsResponse>('/ai/settings', { method: 'PUT', body }),
  validateAIKey: (body: {
    provider: AIProviderSlug;
    model?: string;
    api_key?: string;
    save_if_valid?: boolean;
  }) => apiFetch<AIValidateKeyResponse>('/ai/settings/validate', { method: 'POST', body }),

  // Content Builder (Admin / Teacher)
  builderListSubjects: () => apiFetch<{ items: SubjectSummary[] }>('/builder/subjects?per_page=100'),
  builderCreateSubject: (body: {
    title: string;
    code?: string;
    description?: string;
    accent_color?: string;
    image_url?: string;
    degree_program_id?: string | null;
    organization_id?: string | null;
  }) => apiFetch<SubjectSummary>('/builder/subjects', { method: 'POST', body }),
  builderGetSubjectTree: (subjectId: string) =>
    apiFetch<SubjectTree<AuthorLesson>>(`/builder/subjects/${subjectId}`),
  builderGetCatalog: () =>
    apiFetch<import('@/features/builder/studioTypes').StudioCatalog>('/builder/catalog'),
  builderGetLightTree: (subjectId: string) =>
    apiFetch<import('@/features/builder/studioTypes').StudioSubjectTree>(
      `/builder/subjects/${subjectId}?light=true`,
    ),
  builderCreateDegreeProgram: (body: {
    title: string;
    code?: string;
    description?: string;
    image_url?: string;
    status?: 'draft' | 'published' | 'archived';
    organization_id?: string | null;
  }) =>
    apiFetch<import('@/features/builder/studioTypes').DegreeProgram>('/builder/degree-programs', {
      method: 'POST',
      body,
    }),
  builderUpdateDegreeProgram: (degreeId: string, body: Record<string, unknown>) =>
    apiFetch<import('@/features/builder/studioTypes').DegreeProgram>(
      `/builder/degree-programs/${degreeId}`,
      { method: 'PATCH', body },
    ),
  builderDeleteDegreeProgram: (degreeId: string, options?: { force?: boolean }) =>
    apiFetch<{ message: string }>(
      `/builder/degree-programs/${degreeId}${options?.force ? '?force=true' : ''}`,
      { method: 'DELETE' },
    ),
  builderGetCourseTeachers: (degreeId: string) =>
    apiFetch<{ items: import('@/features/builder/studioTypes').TeacherCandidate[] }>(
      `/builder/degree-programs/${degreeId}/teachers`,
    ),
  builderSetCourseTeachers: (degreeId: string, userIds: string[]) =>
    apiFetch<{ items: import('@/features/builder/studioTypes').TeacherCandidate[] }>(
      `/builder/degree-programs/${degreeId}/teachers`,
      { method: 'PUT', body: { user_ids: userIds } },
    ),
  builderGetCourseContentOptions: (degreeId: string) =>
    apiFetch<import('@/features/builder/studioTypes').CourseContentOptions>(
      `/builder/degree-programs/${degreeId}/content-options`,
    ),
  builderRestoreSubject: (subjectId: string) =>
    apiFetch<SubjectSummary>(`/builder/subjects/${subjectId}/restore`, { method: 'POST' }),
  builderListTeachers: (orgId?: string | null) =>
    apiFetch<{ items: import('@/features/builder/studioTypes').TeacherCandidate[] }>(
      `/builder/teachers${orgId ? `?organization_id=${orgId}` : ''}`,
    ),
  builderGetSubjectTeachers: (subjectId: string) =>
    apiFetch<{ items: import('@/features/builder/studioTypes').TeacherCandidate[] }>(
      `/builder/subjects/${subjectId}/teachers`,
    ),
  builderSetSubjectTeachers: (subjectId: string, userIds: string[]) =>
    apiFetch<{ items: import('@/features/builder/studioTypes').TeacherCandidate[] }>(
      `/builder/subjects/${subjectId}/teachers`,
      { method: 'PUT', body: { user_ids: userIds } },
    ),
  builderMove: (body: {
    entity_type: 'learning_path' | 'module' | 'lesson';
    id: string;
    new_parent_id?: string | null;
    target_type?: 'subject' | 'unit' | 'learning_path' | 'module';
  }) =>
    apiFetch<{ id: string; new_parent_id: string; position: number }>('/builder/move', {
      method: 'POST',
      body,
    }),
  builderCreateSubjectModule: (
    subjectId: string,
    body: { title: string; description?: string; unit_id?: string | null },
  ) =>
    apiFetch<{ id: string; subject_id: string; unit_id: string | null; title: string }>(
      `/builder/subjects/${subjectId}/modules`,
      { method: 'POST', body },
    ),
  builderCreateUnitModule: (unitId: string, body: { title: string; description?: string }) =>
    apiFetch<{ id: string; subject_id: string; unit_id: string; title: string }>(
      `/builder/units/${unitId}/modules`,
      { method: 'POST', body },
    ),
  builderListTrails: (filter?: string | { subjectId?: string; degreeProgramId?: string }) => {
    const params = new URLSearchParams();
    if (typeof filter === 'string' && filter) {
      params.set('subject_id', filter);
    } else if (filter && typeof filter === 'object') {
      if (filter.subjectId) params.set('subject_id', filter.subjectId);
      if (filter.degreeProgramId) params.set('degree_program_id', filter.degreeProgramId);
    }
    const qs = params.toString();
    return apiFetch<{ items: import('@/features/builder/studioTypes').StudioTrailSummary[] }>(
      `/builder/trails${qs ? `?${qs}` : ''}`,
    );
  },
  builderCreateTrail: (body: Record<string, unknown>) =>
    apiFetch<import('@/features/builder/studioTypes').StudioTrailDetail>('/builder/trails', {
      method: 'POST',
      body,
    }),
  builderGetTrail: (trailId: string) =>
    apiFetch<import('@/features/builder/studioTypes').StudioTrailDetail>(
      `/builder/trails/${trailId}`,
    ),
  builderUpdateTrail: (trailId: string, body: Record<string, unknown>) =>
    apiFetch<import('@/features/builder/studioTypes').StudioTrailDetail>(
      `/builder/trails/${trailId}`,
      { method: 'PATCH', body },
    ),
  builderDeleteTrail: (trailId: string) =>
    apiFetch<{ message: string }>(`/builder/trails/${trailId}`, { method: 'DELETE' }),
  builderAddTrailItem: (trailId: string, body: { item_type: 'module' | 'lesson'; target_id: string }) =>
    apiFetch<import('@/features/builder/studioTypes').StudioTrailDetail>(
      `/builder/trails/${trailId}/items`,
      { method: 'POST', body },
    ),
  builderRemoveTrailItem: (trailId: string, itemId: string) =>
    apiFetch<import('@/features/builder/studioTypes').StudioTrailDetail>(
      `/builder/trails/${trailId}/items/${itemId}`,
      { method: 'DELETE' },
    ),
  builderReorderTrailItems: (trailId: string, orderedIds: string[]) =>
    apiFetch<import('@/features/builder/studioTypes').StudioTrailDetail>(
      `/builder/trails/${trailId}/items/reorder`,
      { method: 'PUT', body: { ordered_ids: orderedIds } },
    ),
  builderGetLessonReferences: (lessonId: string) =>
    apiFetch<{ lesson_id: string; trails: Array<{ id: string; title: string; status: string }> }>(
      `/builder/lessons/${lessonId}/references`,
    ),
  builderValidateLesson: (lessonId: string) =>
    apiFetch<{ lesson_id: string; valid: boolean; issues: string[]; warnings: string[] }>(
      `/builder/lessons/${lessonId}/validation`,
    ),
  builderListLessonVersions: (lessonId: string) =>
    apiFetch<{
      lesson_id: string;
      current_version: number;
      status: string;
      has_unpublished_changes: boolean;
      versions: Array<{
        id: string;
        version_number: number;
        title: string;
        summary: string;
        estimated_minutes: number;
        activity_count: number;
        published_at: string;
        published_by_name: string;
        is_current: boolean;
      }>;
    }>(`/builder/lessons/${lessonId}/versions`),
  builderPublishModule: (moduleId: string) =>
    apiFetch<{
      module_id: string;
      published_count: number;
      skipped_count: number;
      published_lesson_ids: string[];
      skipped: Array<{ lesson_id: string; title: string; issues: string[] }>;
    }>(`/builder/modules/${moduleId}/publish`, { method: 'POST', body: {} }),
  builderGetSubjectReferencedTrails: (subjectId: string) =>
    apiFetch<{
      subject_id: string;
      items: import('@/features/builder/studioTypes').StudioTrailSummary[];
    }>(`/builder/subjects/${subjectId}/referenced-trails`),
  listStudentTrails: (subjectId?: string) =>
    apiFetch<{ items: import('@/api/types').StudentTrailSummary[] }>(
      `/trails${subjectId ? `?subject_id=${encodeURIComponent(subjectId)}` : ''}`,
    ),
  getStudentTrail: (trailId: string) =>
    apiFetch<import('@/api/types').StudentTrailDetail>(`/trails/${trailId}`),
  builderGetLesson: (lessonId: string) =>
    apiFetch<import('@/features/builder/studioTypes').StudioLessonDetail>(
      `/builder/lessons/${lessonId}`,
    ),
  builderUpdateSubject: (subjectId: string, body: Record<string, unknown>) =>
    apiFetch<SubjectSummary>(`/builder/subjects/${subjectId}`, { method: 'PATCH', body }),
  builderDeleteSubject: (subjectId: string) =>
    apiFetch<{ message: string }>(`/builder/subjects/${subjectId}`, { method: 'DELETE' }),
  builderCreateCompetency: (body: {
    subject_id: string;
    code: string;
    name: string;
    bloom_level: string;
  }) => apiFetch<Record<string, unknown>>('/builder/competencies', { method: 'POST', body }),
  builderCreateUnit: (subjectId: string, body: { title: string; description?: string }) =>
    apiFetch<{ id: string; title: string }>(`/builder/subjects/${subjectId}/units`, {
      method: 'POST',
      body,
    }),
  builderUpdateUnit: (unitId: string, body: { title?: string; description?: string }) =>
    apiFetch<{ id: string; title: string }>(`/builder/units/${unitId}`, { method: 'PATCH', body }),
  builderDeleteUnit: (unitId: string) =>
    apiFetch<{ message: string }>(`/builder/units/${unitId}`, { method: 'DELETE' }),
  builderUpdatePath: (pathId: string, body: { title?: string; description?: string }) =>
    apiFetch<{ id: string; title: string }>(`/builder/learning-paths/${pathId}`, {
      method: 'PATCH',
      body,
    }),
  builderDeletePath: (pathId: string) =>
    apiFetch<{ message: string }>(`/builder/learning-paths/${pathId}`, { method: 'DELETE' }),
  builderUpdateModule: (
    moduleId: string,
    body: {
      title?: string;
      description?: string;
      emoji?: string;
      illustration_key?: string;
      image_url?: string;
    },
  ) =>
    apiFetch<{
      id: string;
      title: string;
      description?: string;
      emoji?: string;
      illustration_key?: string;
      image_url?: string;
    }>(`/builder/modules/${moduleId}`, {
      method: 'PATCH',
      body,
    }),
  builderDeleteModule: (moduleId: string) =>
    apiFetch<{ message: string }>(`/builder/modules/${moduleId}`, { method: 'DELETE' }),
  builderCreatePath: (unitId: string, body: { title: string; description?: string }) =>
    apiFetch<{ id: string; title: string }>(`/builder/units/${unitId}/learning-paths`, {
      method: 'POST',
      body,
    }),
  builderCreateModule: (pathId: string, body: { title: string; description?: string }) =>
    apiFetch<{ id: string; title: string }>(`/builder/learning-paths/${pathId}/modules`, {
      method: 'POST',
      body,
    }),
  builderCreateLesson: (
    moduleId: string,
    body: {
      title: string;
      summary?: string;
      objective?: string;
      content_html?: string;
      estimated_minutes?: number;
    },
  ) => apiFetch<AuthorLesson>(`/builder/modules/${moduleId}/lessons`, { method: 'POST', body }),
  builderUpdateLesson: (lessonId: string, body: Record<string, unknown>) =>
    apiFetch<AuthorLesson>(`/builder/lessons/${lessonId}`, { method: 'PATCH', body }),
  builderDeleteLesson: (lessonId: string) =>
    apiFetch<{ message: string }>(`/builder/lessons/${lessonId}`, { method: 'DELETE' }),
  builderCreateActivity: (lessonId: string, body: Record<string, unknown>) =>
    apiFetch<AuthorActivity>(`/builder/lessons/${lessonId}/activities`, { method: 'POST', body }),
  builderUpdateActivity: (activityId: string, body: Record<string, unknown>) =>
    apiFetch<AuthorActivity>(`/builder/activities/${activityId}`, { method: 'PATCH', body }),
  builderDeleteActivity: (activityId: string) =>
    apiFetch<{ message: string }>(`/builder/activities/${activityId}`, { method: 'DELETE' }),
  builderReorder: (body: {
    entity_type: 'unit' | 'learning_path' | 'module' | 'lesson' | 'activity';
    parent_id: string;
    ordered_ids: string[];
  }) => apiFetch<{ reordered: Array<{ id: string; position: number }> }>('/builder/reorder', { method: 'POST', body }),
  builderDuplicate: (
    entityType:
      | 'degree_program'
      | 'subject'
      | 'unit'
      | 'learning_path'
      | 'module'
      | 'lesson'
      | 'activity',
    id: string,
    options?: { include_content?: boolean },
  ) =>
    apiFetch<Record<string, unknown>>('/builder/duplicate', {
      method: 'POST',
      body: {
        entity_type: entityType,
        id,
        ...(options?.include_content !== undefined
          ? { include_content: options.include_content }
          : {}),
      },
    }),
  builderExportSubject: (subjectId: string) =>
    apiFetch<Record<string, unknown>>(`/builder/subjects/${subjectId}/export`),
  builderImportSubject: (bundle: Record<string, unknown>) =>
    apiFetch<SubjectTree<AuthorLesson>>('/builder/subjects/import', { method: 'POST', body: bundle }),

  // Editorial Actions
  editorialAction: (
    entityType: 'subject' | 'lesson',
    entityId: string,
    action: 'submit-review' | 'approve' | 'reject' | 'publish' | 'archive',
    note = '',
  ) =>
    apiFetch<Record<string, unknown>>(`/content/${entityType}/${entityId}/${action}`, {
      method: 'POST',
      body: note ? { note } : {},
    }),

  // Organizations & Analytics (Teacher / Admin)
  listOrganizations: () => apiFetch<{ items: Organization[] }>('/organizations?per_page=50'),
  createOrganization: (body: { name: string; description?: string; timezone?: string }) =>
    apiFetch<Organization>('/organizations', { method: 'POST', body }),
  addOrgMember: (
    orgId: string,
    body: { email?: string; user_id?: string; role: 'org_admin' | 'teacher' | 'student' },
  ) =>
    apiFetch<{
      membership_id: string;
      organization_id: string;
      user_id: string;
      email: string;
      full_name: string;
      role: string;
      status: string;
    }>(`/organizations/${orgId}/members`, { method: 'POST', body }),
  removeOrgMember: (orgId: string, userId: string) =>
    apiFetch<{ message: string }>(`/organizations/${orgId}/members/${userId}`, {
      method: 'DELETE',
    }),
  listClasses: (orgId: string) => apiFetch<{ items: ClassRoom[] }>(`/organizations/${orgId}/classes`),
  createClass: (orgId: string, body: { name: string; code: string; term?: string }) =>
    apiFetch<ClassRoom>(`/organizations/${orgId}/classes`, { method: 'POST', body }),
  enrollStudent: (orgId: string, classId: string, email: string) =>
    apiFetch<Record<string, unknown>>(`/organizations/${orgId}/classes/${classId}/enrollments`, {
      method: 'POST',
      body: { email },
    }),
  getAnalyticsOverview: (orgId?: string) =>
    apiFetch<AnalyticsOverview>(`/analytics/overview${orgId ? `?organization_id=${orgId}` : ''}`),
  getClassReport: (classId: string) =>
    apiFetch<{
      class: { id: string; name: string; code: string; term: string };
      students: Array<{
        user_id: string;
        full_name: string;
        email: string;
        completed_lessons: number;
        attempts: number;
        accuracy_pct: number;
        total_xp: number;
        avg_mastery_pct: number;
      }>;
    }>(`/analytics/classes/${classId}`),

  // Platform Administration
  adminGetDashboard: (params?: { days?: number; organization_id?: string }) => {
    const qs = new URLSearchParams();
    if (params?.days !== undefined) qs.set('days', String(params.days));
    if (params?.organization_id) qs.set('organization_id', params.organization_id);
    const q = qs.toString();
    return apiFetch<AdminDashboardResponse>(`/admin/dashboard${q ? `?${q}` : ''}`);
  },
  adminListUsers: (params?: {
    page?: number;
    per_page?: number;
    q?: string;
    organization_id?: string;
    role?: string;
    status?: string;
    days?: number;
    sort?: string;
  }) => {
    const qs = new URLSearchParams();
    qs.set('page', String(params?.page ?? 1));
    qs.set('per_page', String(params?.per_page ?? 20));
    if (params?.q) qs.set('q', params.q);
    if (params?.organization_id) qs.set('organization_id', params.organization_id);
    if (params?.role) qs.set('role', params.role);
    if (params?.status) qs.set('status', params.status);
    if (params?.days) qs.set('days', String(params.days));
    if (params?.sort) qs.set('sort', params.sort);
    return apiFetch<{
      items: AdminUserRow[];
      total: number;
      page: number;
      per_page: number;
      total_pages?: number;
    }>(`/admin/users?${qs.toString()}`);
  },
  adminCreateUser: (body: {
    full_name: string;
    email: string;
    organization_id?: string | null;
    org_role?: 'org_admin' | 'teacher' | 'student';
    global_roles?: RoleSlug[];
    status?: 'active' | 'invited';
    course_ids?: string[];
    send_invite?: boolean;
    password?: string;
  }) => apiFetch<AdminUserRow>('/admin/users', { method: 'POST', body }),
  adminGetUserDetail: (userId: string) => apiFetch<AdminUserDetail>(`/admin/users/${userId}`),
  adminUpdateUser: (
    userId: string,
    body: {
      full_name?: string;
      status?: 'active' | 'suspended' | 'invited';
      global_roles?: RoleSlug[];
      memberships?: Array<{
        organization_id: string;
        role: 'org_admin' | 'teacher' | 'student';
        status: 'active' | 'suspended';
      }>;
      course_ids?: string[];
    },
  ) => apiFetch<AdminUserDetail>(`/admin/users/${userId}`, { method: 'PATCH', body }),
  adminSetUserStatus: (userId: string, status: 'active' | 'suspended') =>
    apiFetch<{ id: string; status: string; is_active: boolean }>(`/admin/users/${userId}/status`, {
      method: 'POST',
      body: { status },
    }),
  adminSendUserInvite: (userId: string) =>
    apiFetch<{ invite_id: string; invite_url: string; expires_at: string; message: string }>(
      `/admin/users/${userId}/invite`,
      { method: 'POST', body: {} },
    ),
  adminResetUserAccess: (userId: string) =>
    apiFetch<{ reset_url: string; expires_at: string; message: string }>(
      `/admin/users/${userId}/reset-access`,
      { method: 'POST', body: {} },
    ),
  adminAnonymizeUser: (userId: string) =>
    apiFetch<{ message: string }>(`/admin/users/${userId}`, { method: 'DELETE' }),
  adminUpdateUserRoles: (userId: string, roles: RoleSlug[]) =>
    apiFetch<UserProfile>(`/admin/users/${userId}/roles`, {
      method: 'PATCH',
      body: { roles },
    }),

  adminListOrganizations: (params?: {
    page?: number;
    per_page?: number;
    q?: string;
    status?: string;
  }) => {
    const qs = new URLSearchParams();
    qs.set('page', String(params?.page ?? 1));
    qs.set('per_page', String(params?.per_page ?? 20));
    if (params?.q) qs.set('q', params.q);
    if (params?.status) qs.set('status', params.status);
    return apiFetch<{
      items: AdminOrganizationRow[];
      total: number;
      page: number;
      per_page: number;
    }>(`/admin/organizations?${qs.toString()}`);
  },
  adminCreateOrganization: (body: {
    name: string;
    trade_name?: string;
    identifier?: string;
    cnpj?: string;
    slug?: string;
    description?: string;
    logo_url?: string;
    contact_email?: string;
    contact_phone?: string;
    timezone?: string;
    status?: 'active' | 'suspended' | 'archived';
  }) => apiFetch<AdminOrganizationRow>('/admin/organizations', { method: 'POST', body }),
  adminGetOrganizationDetail: (orgId: string) =>
    apiFetch<AdminOrganizationDetail>(`/admin/organizations/${orgId}`),
  adminUpdateOrganization: (orgId: string, body: Record<string, unknown>) =>
    apiFetch<AdminOrganizationRow>(`/admin/organizations/${orgId}`, { method: 'PATCH', body }),
  adminSetOrganizationStatus: (orgId: string, status: 'active' | 'suspended' | 'archived') =>
    apiFetch<AdminOrganizationRow>(`/admin/organizations/${orgId}/status`, {
      method: 'POST',
      body: { status },
    }),
  adminDeleteOrganization: (
    orgId: string,
    body?: {
      content_action?: 'unlink' | 'delete_all';
      target_organization_id?: string | null;
      confirm_name?: string;
    },
  ) =>
    apiFetch<{
      message: string;
      deleted_organization_id: string;
      content_action: string;
      unlinked_members_count: number;
      affected_courses_count: number;
      affected_subjects_count: number;
    }>(`/admin/organizations/${orgId}`, {
      method: 'DELETE',
      body: body ?? {},
    }),

  adminGetGamification: () => apiFetch<AdminGamificationResponse>('/admin/gamification'),
  adminUpdateGamificationSettings: (body: Omit<AdminGamificationSettings, 'version' | 'updated_at'>) =>
    apiFetch<AdminGamificationResponse>('/admin/gamification/settings', { method: 'PUT', body }),
  adminUpdateGamificationLevels: (levels: AdminLevelDefinition[]) =>
    apiFetch<AdminGamificationResponse>('/admin/gamification/levels', {
      method: 'PUT',
      body: { levels },
    }),
  adminCreateAchievement: (body: Omit<AdminAchievementDefinition, 'id' | 'slug'> & { slug?: string }) =>
    apiFetch<AdminGamificationResponse>('/admin/gamification/achievements', {
      method: 'POST',
      body,
    }),
  adminUpdateAchievement: (achId: string, body: Partial<AdminAchievementDefinition>) =>
    apiFetch<AdminGamificationResponse>(`/admin/gamification/achievements/${achId}`, {
      method: 'PATCH',
      body,
    }),

  adminGetPlatformSettings: () =>
    apiFetch<AdminPlatformSettingsResponse>('/admin/platform-settings'),
  adminUpdatePlatformSettings: (body: Record<string, unknown>) =>
    apiFetch<AdminPlatformSettingsResponse>('/admin/platform-settings', { method: 'PUT', body }),
  adminGetIntegrations: () => apiFetch<AdminIntegrationsResponse>('/admin/integrations'),
  adminUpdateResendIntegration: (body: {
    enabled: boolean;
    api_key?: string;
    clear_api_key?: boolean;
    from_name: string;
    from_email: string;
    reply_to?: string;
    app_base_url?: string;
  }) =>
    apiFetch<ResendIntegrationConfig>('/admin/integrations/resend', {
      method: 'PUT',
      body,
    }),
  adminValidateResendIntegration: (body?: { api_key?: string }) =>
    apiFetch<ResendValidateResponse>('/admin/integrations/resend/validate', {
      method: 'POST',
      body: body ?? {},
    }),
  adminSendResendTestEmail: (body: {
    to_email: string;
    api_key?: string;
    from_name?: string;
    from_email?: string;
    reply_to?: string;
  }) =>
    apiFetch<{ sent: boolean; message_id: string; message: string }>(
      '/admin/integrations/resend/test-email',
      {
        method: 'POST',
        body,
      },
    ),
  adminUploadLogo: (file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    return apiFetch<{
      url: string;
      filename: string;
      mime_type: string;
      size_bytes: number;
    }>('/admin/uploads/logo', {
      method: 'POST',
      body: fd,
    });
  },

  listAuditLogs: (params?: {
    page?: number;
    per_page?: number;
    category?: string;
    action?: string;
    organization_id?: string;
    actor_user_id?: string;
    days?: number;
  }) => {
    const qs = new URLSearchParams();
    qs.set('page', String(params?.page ?? 1));
    qs.set('per_page', String(params?.per_page ?? 25));
    if (params?.category) qs.set('category', params.category);
    if (params?.action) qs.set('action', params.action);
    if (params?.organization_id) qs.set('organization_id', params.organization_id);
    if (params?.actor_user_id) qs.set('actor_user_id', params.actor_user_id);
    if (params?.days) qs.set('days', String(params.days));
    return apiFetch<{ items: AuditLogItem[]; total: number; page: number; per_page: number }>(
      `/audit-logs?${qs.toString()}`,
    );
  },
};

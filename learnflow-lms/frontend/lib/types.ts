// Shared TypeScript types matching docs/openapi.yaml.

// The four user roles in the system.
export type Role = "student" | "instructor" | "department_head" | "admin";

// Possible account statuses.
export type AccountStatus = "active" | "suspended" | "pending" | "rejected";

// Legacy role choice (deprecated; retained for historical profile rows).
export type RequestedRole = "student" | "instructor";

// The kind of course; the study method suggester uses this to choose methods.
export type CourseKind = "theory" | "problem_solving" | "programming" | "writing";

// The type of upcoming assessment a student is preparing for.
export type AssessmentKind = "none" | "quiz" | "assignment" | "midterm" | "final";

// Pagination metadata returned by backend list endpoints.
export interface PaginationMeta {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface PaginatedResponse<T, M = PaginationMeta> {
  data: T[];
  meta: M;
}

// One row of the departments table.
export interface Department {
  id: string;
  name: string;
  code: string;
  created_at: string;
  updated_at: string;
}

// One row of the audit_log table.
export interface AuditLogEntry {
  id: string;
  actor_id: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
  actor?: {
    id: string;
    full_name: string;
    email: string | null;
    user_code?: string | null;
  } | null;
}

// One row of the instructor_applications table (deprecated; retained for history).
export interface InstructorApplication {
  id: string;
  user_id: string;
  institution: string;
  department: string;
  qualifications: string;
  bio: string;
  reason: string | null;
  cv_path: string | null;
  cv_signed_url?: string | null;
  status: "pending" | "approved" | "rejected";
  review_note: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  created_at: string;
  applicant?: {
    id: string;
    full_name: string;
    email: string | null;
    avatar_url: string | null;
    status: AccountStatus;
    role: Role;
    created_at?: string;
  } | null;
  reviewer?: {
    id: string;
    full_name: string;
    email: string | null;
  } | null;
}

// One row of the profiles table.
export interface Profile {
  id: string;
  full_name: string;
  email: string | null;
  contact_email?: string | null;
  user_code?: string | null;
  role: Role;
  status: AccountStatus;
  requested_role?: RequestedRole;
  department: string | null;
  department_id?: string | null;
  study_year: string | null;
  bio: string | null;
  avatar_url: string | null;
  avatar_signed_url?: string | null;
  must_change_password?: boolean;
  created_by?: string | null;
  latest_application?: InstructorApplication | null;
  created_at: string;
}

// One row of the courses table.
export interface Course {
  id: string;
  instructor_id: string;
  title: string;
  description: string | null;
  category: string | null;
  kind: CourseKind;
  objectives: string | null;
  prerequisites: string | null;
  enrollment: "open" | "approval" | "restricted";
  status: "draft" | "published" | "archived";
  min_quiz_score: number | null;
  created_at?: string;
}

// Detailed course payload returned by GET /courses/:id.
export interface CourseDetail extends Course {
  course_modules: CourseModule[];
  materials: Material[];
  viewer_enrollment?: {
    id: string;
    status: string;
  } | null;
  completed_lesson_ids?: string[];
}

// One row of the lessons table.
export interface Lesson {
  id: string;
  module_id: string;
  title: string;
  content: string | null;
  position: number;
  required?: boolean;
}

// One row of the course_modules table, with its lessons attached by the query.
export interface CourseModule {
  id: string;
  course_id: string;
  title: string;
  position: number;
  lessons: Lesson[];
}

// One row of the materials table (an uploaded course file).
export interface Material {
  id: string;
  course_id: string;
  module_id: string | null;
  title: string;
  file_path: string;
  file_type: string | null;
  url?: string | null;
}

// One row of the assignments table.
export interface Assignment {
  id: string;
  course_id: string;
  title: string;
  instructions: string | null;
  due_at: string;
  max_score: number | null;
  allow_resubmit: boolean | null;
}

// One row of the submissions table (a student's answer to an assignment).
export interface Submission {
  id: string;
  assignment_id: string;
  student_id: string;
  text_answer: string | null;
  file_path: string | null;
  url?: string | null;
  submitted_at: string;
  score: number | null;
  feedback: string | null;
  graded_at: string | null;
}

// Assignment row returned by GET /me/assignments.
export interface MyAssignmentItem extends Assignment {
  courses?: { title: string } | null;
  my_submission?: {
    id: string;
    score: number | null;
    submitted_at: string;
    graded_at: string | null;
  } | null;
}

// Assignment row returned by GET /courses/:id/assignments.
export interface CourseAssignmentItem extends Assignment {
  submission_count: number;
}

// Detailed assignment payload returned by GET /assignments/:id.
export interface AssignmentDetail extends Assignment {
  courses?: {
    id: string;
    title: string;
    instructor_id: string;
  } | null;
  my_submissions: Submission[];
}

// Submission row returned to instructors by GET /assignments/:id/submissions.
export interface SubmissionWithStudent extends Submission {
  profiles?: {
    id: string;
    full_name: string;
    email: string | null;
  } | null;
}

// Course gradebook payload returned by GET /courses/:id/gradebook.
export interface CourseGradebook {
  course: {
    id: string;
    title: string;
    status: string;
  };
  total_lessons: number;
  assignments: Array<{
    id: string;
    title: string;
    max_score: number | null;
    due_at: string;
  }>;
  students: Array<{
    student_id: string;
    full_name: string;
    email: string | null;
    user_code?: string | null;
    study_year?: string | null;
    section?: string | null;
    enrollment_status: string;
    completed_lessons: number;
    total_lessons: number;
    submitted_count?: number;
    average_percent: number | null;
    submissions: Record<
      string,
      {
        id: string;
        score: number | null;
        submitted_at: string;
        graded_at: string | null;
      }
    >;
  }>;
}

// Student transcript payload returned by GET /me/grades.
export interface StudentGradesResponse {
  courses: Array<{
    course_id: string;
    title: string;
    category: string | null;
    enrollment_status: string;
    completed_lessons: number;
    total_lessons: number;
    average_percent: number | null;
    assignments: Array<{
      id: string;
      course_id: string;
      course_title: string;
      title: string;
      due_at: string;
      max_score: number;
      submission: Submission | null;
    }>;
  }>;
}

// One row of the announcements table.
export interface Announcement {
  id: string;
  course_id: string;
  author_id: string | null;
  title: string;
  body: string | null;
  created_at: string;
  profiles?: {
    id: string;
    full_name: string;
    role: Role;
  } | null;
}

// One row of the notifications table.
export interface AppNotification {
  id: string;
  user_id: string;
  type: string;
  message: string;
  link: string | null;
  is_read: boolean;
  created_at: string;
}

export type QuizQuestionType =
  | "single_choice"
  | "multi_select"
  | "true_false"
  | "short_answer"
  | "numeric"
  | "essay"
  | "matching";

export type QuizShowResultsMode = "immediately" | "after_due" | "manual";

export type QuizGradingStatus = "in_progress" | "submitted" | "needs_grading" | "graded";

// One row of the quizzes table.
export interface Quiz {
  id: string;
  course_id: string;
  lesson_id: string | null;
  title: string;
  description?: string | null;
  instructions?: string | null;
  opens_at: string | null;
  due_at: string | null;
  duration_min: number | null;
  pass_score: number | null;
  max_attempts: number | null;
  shuffle: boolean | null;
  shuffle_options?: boolean | null;
  pool_size?: number | null;
  show_results_mode?: QuizShowResultsMode;
  require_fullscreen?: boolean;
  track_integrity?: boolean;
  results_released_at?: string | null;
}

// Course quiz summary item returned by GET /courses/:id/quizzes.
export interface CourseQuizItem extends Quiz {
  question_count: number;
  bank_count?: number;
  attempts_used: number;
  best_score: number | null;
  passed: boolean;
  in_progress_attempt_id: string | null;
}

// One option belonging to a quiz question (is_correct omitted for students while active).
export interface QuizOption {
  id: string;
  question_id: string;
  label: string;
  is_correct?: boolean;
}

export interface QuizMatchingPair {
  left: string;
  right: string;
}

export interface QuizAnswerKey {
  value?: boolean | number;
  tolerance?: number;
  unit?: string | null;
  accepted?: string[];
  case_sensitive?: boolean;
  match_mode?: "exact" | "contains";
  rubric?: string | null;
  max_words?: number | null;
  pairs?: QuizMatchingPair[];
}

export interface QuizAnswerRecord {
  question_id: string;
  option_id: string | null;
  response_json?: Record<string, unknown>;
  is_correct?: boolean | null;
  earned_points?: number | null;
  max_points?: number | null;
  feedback?: string | null;
  needs_manual_grade?: boolean;
  graded_by?: string | null;
  graded_at?: string | null;
}

// One quiz question (answer_key & explanation omitted for students while active).
export interface QuizQuestion {
  id: string;
  quiz_id: string;
  prompt: string;
  position: number;
  question_type?: QuizQuestionType;
  points?: number;
  explanation?: string | null;
  topic?: string | null;
  difficulty?: "easy" | "medium" | "hard";
  answer_key?: QuizAnswerKey;
  options: QuizOption[];
  matching_left?: string[];
  matching_right?: string[];
  max_words?: number | null;
  unit?: string | null;
  answer_result?: {
    is_correct: boolean | null;
    earned_points: number | null;
    max_points: number | null;
    feedback: string | null;
    needs_manual_grade: boolean;
  } | null;
}

// One row of the quiz_attempts table.
export interface QuizAttempt {
  id: string;
  quiz_id: string;
  student_id: string;
  score: number | null;
  passed: boolean | null;
  started_at: string;
  finished_at: string | null;
  expires_at?: string | null;
  grading_status?: QuizGradingStatus;
  auto_score?: number | null;
  manual_score?: number | null;
  earned_points?: number | null;
  total_points?: number | null;
  integrity_count?: number;
  submitted_reason?: string | null;
  extra_minutes_applied?: number;
  question_order?: string[];
  option_order?: Record<string, string[]>;
  quiz_answers?: QuizAnswerRecord[];
  profiles?: {
    id: string;
    full_name: string;
    email: string | null;
    user_code?: string | null;
    study_year?: string | null;
    section?: string | null;
  } | null;
}

// Safe student attempt payload returned by start/get/submit endpoints.
export interface StudentAttemptPayload {
  attempt: QuizAttempt;
  reveal_key: boolean;
  questions: QuizQuestion[];
  saved_answers: Array<{
    question_id: string;
    option_id: string | null;
    response_json?: Record<string, unknown>;
  }>;
  server_now: string;
}

// Detailed quiz payload returned by GET /quizzes/:id.
export interface QuizDetail extends Quiz {
  question_count?: number;
  total_points?: number;
  accommodation?: {
    extra_minutes: number;
    extra_attempts: number;
    extended_due_at: string | null;
  } | null;
  courses?: {
    id: string;
    title: string;
    instructor_id: string;
    department_id?: string | null;
  } | null;
  questions: QuizQuestion[];
  my_attempts: QuizAttempt[];
}

export interface QuizAccommodationItem {
  quiz_id: string;
  student_id: string;
  extra_minutes: number;
  extra_attempts: number;
  extended_due_at: string | null;
  note: string | null;
  profiles?: {
    id: string;
    full_name: string;
    email: string | null;
    user_code?: string | null;
  } | null;
}

export interface QuizMonitorSnapshot {
  summary: {
    total: number;
    in_progress: number;
    needs_grading: number;
    flagged: number;
  };
  attempts: Array<{
    id: string;
    student_id: string;
    profiles?: {
      id: string;
      full_name: string;
      email: string | null;
      user_code?: string | null;
    } | null;
    grading_status: QuizGradingStatus;
    started_at: string;
    finished_at: string | null;
    expires_at: string | null;
    score: number | null;
    passed: boolean | null;
    answered_count: number;
    integrity_count: number;
    submitted_reason: string | null;
    recent_events: Array<{
      id: string;
      event_type: string;
      created_at: string;
    }>;
  }>;
  server_now: string;
}

export interface QuizItemAnalysis {
  quiz_id: string;
  finished_attempts: number;
  average_score: number;
  pass_rate: number;
  items: Array<{
    question_id: string;
    prompt: string;
    question_type: QuizQuestionType;
    topic: string | null;
    difficulty: string;
    max_points: number;
    responses: number;
    correct_count: number;
    correct_rate: number;
    avg_points: number;
    option_distribution: Array<{
      id: string;
      label: string;
      is_correct: boolean;
      count: number;
    }>;
  }>;
}

// One row of the discussion_posts table.
export interface DiscussionPost {
  id: string;
  course_id: string | null;
  group_id: string | null;
  parent_id: string | null;
  author_id: string;
  body: string;
  reported: boolean;
  created_at: string;
  profiles?: {
    id: string;
    full_name: string;
    role: Role;
  } | null;
}

// One row of the study_groups table with membership metadata.
export interface StudyGroup {
  id: string;
  course_id: string | null;
  name: string;
  goal: string | null;
  owner_id: string;
  created_at: string;
  member_count?: number;
  is_member?: boolean;
  courses?: { id: string; title: string } | null;
  profiles?: { id: string; full_name: string } | null;
}

// Detailed study group payload returned by GET /study-groups/:id.
export interface StudyGroupDetail extends StudyGroup {
  study_group_members?: Array<{
    student_id: string;
    profiles?: { id: string; full_name: string; role: Role } | null;
  }>;
  posts: DiscussionPost[];
}

// One row of the certificates table.
export interface Certificate {
  id: string;
  student_id: string;
  course_id: string;
  code: string;
  file_path: string | null;
  issued_at: string;
  profiles?: { id: string; full_name: string } | null;
  courses?: {
    id: string;
    title: string;
    category: string | null;
    profiles?: { full_name: string } | null;
  } | null;
}

// Public verification response returned by GET /certificates/verify/:code.
export interface CertificateVerification {
  valid: boolean;
  id?: string;
  code?: string;
  issued_at?: string;
  student_name?: string;
  course_id?: string;
  course_title?: string;
  instructor_name?: string;
}

// One row of the study_methods table: a study technique the platform can recommend.
export interface StudyMethod {
  id: number;
  slug: string;
  name: string;
  description: string;
  best_for: string;
  steps: string[];
  min_minutes: number | null;
}

// One row of the study_method_rules table: a condition that favours a method.
// A null condition means "any value".
export interface StudyMethodRule {
  id: number;
  method_id: number;
  course_kind: CourseKind | null;
  assessment: AssessmentKind | null;
  max_days_left: number | null;
  min_days_left: number | null;
  max_confidence: number | null;
  max_last_score: number | null;
  min_session_min: number | null;
  weight: number;
  reason: string;
}

// The possible states of a planned study session.
export type SessionStatus = "planned" | "in_progress" | "completed" | "partial" | "missed" | "rescheduled";

// One row of the study_sessions table.
export interface StudySession {
  id: string;
  student_id: string;
  course_id: string | null;
  assignment_id: string | null;
  method_id: number | null;
  method_reason: string | null;
  title: string;
  planned_start: string;
  planned_minutes: number;
  status: SessionStatus;
  actual_minutes: number | null;
  notes: string | null;
  rescheduled_from: string | null;
  plan_id?: string | null;
  lesson_id?: string | null;
  quiz_id?: string | null;
  auto_generated?: boolean;
  student_edited?: boolean;
}

// Study session enriched with course title and study method name.
export interface StudySessionWithRelations extends StudySession {
  courses?: { title: string } | null;
  study_methods?: { name: string } | null;
}

// Material attachment belonging to a study session, with temporary signed URL.
export interface SessionAttachmentDetail {
  id: string;
  material_id: string | null;
  personal_material_id: string | null;
  title: string;
  kind: string;
  file_type: string | null;
  file_path: string;
  url: string | null;
}

// Detailed study session room payload returned by GET /study-sessions/:id.
export interface StudySessionDetail extends StudySession {
  courses?: { title: string } | null;
  study_methods?: StudyMethod | null;
  attachments: SessionAttachmentDetail[];
  available_course_materials: Array<{
    id: string;
    title: string;
    file_path: string;
    file_type: string | null;
  }>;
}

// Input payload sent to POST /suggest.
export interface SuggesterInput {
  courseKind: CourseKind;
  assessment: AssessmentKind;
  daysLeft: number | null;
  confidence: number | null;
  lastQuizScore: number | null;
  sessionMinutes: number;
}

// One ranked suggestion returned by POST /suggest.
export interface MethodSuggestion {
  method: StudyMethod;
  score: number;
  reasons: string[];
}

// One row of personal_materials with optional signed URL.
export interface PersonalMaterial {
  id: string;
  student_id: string;
  course_id: string | null;
  title: string;
  file_path: string;
  file_type: string | null;
  url?: string | null;
  created_at: string;
}

export interface StudyPlanSummary {
  sessions_created?: number;
  removed_stale_auto?: number;
  preserved_sessions?: number;
  unscheduled_count?: number;
  unscheduled_items?: Array<{ title: string; kind: string; reason: string }>;
  courses_covered?: number;
  generated_at?: string;
}

export interface StudyPlan {
  id: string;
  student_id: string;
  title: string;
  horizon_days: number;
  daily_cap_min: number;
  status: "active" | "archived";
  summary: StudyPlanSummary;
  generated_at: string;
}

export interface PlanJob {
  id: string;
  plan_id: string | null;
  trigger_reason: string;
  status: "pending" | "processing" | "completed" | "failed";
  result: StudyPlanSummary;
  error_message: string | null;
  created_at: string;
  completed_at: string | null;
}

export interface StudyPlanState {
  plan: StudyPlan | null;
  jobs: PlanJob[];
  counts: {
    auto_upcoming: number;
    protected_sessions: number;
    total_sessions: number;
  };
}

export interface StudyAdherenceSummary {
  scope: "course" | "department";
  enrolled_students: number;
  privacy_suppressed: boolean;
  students_with_active_plan: number;
  students_with_sessions_7d: number;
  planned_sessions_30d: number;
  completed_sessions_30d: number;
  missed_sessions_30d: number;
  adherence_percent: number | null;
  avg_actual_minutes_per_student_7d: number;
}

// One row of study_tasks.
export interface StudyTask {
  id: string;
  student_id: string;
  course_id: string | null;
  assignment_id: string | null;
  quiz_id: string | null;
  title: string;
  due_at: string | null;
  priority: "low" | "medium" | "high";
  est_minutes: number | null;
  status: "pending" | "completed" | "overdue";
  confidence: number | null;
  created_at: string;
  courses?: { title: string } | null;
}

// One row of planner_preferences.
export interface PlannerPreferences {
  student_id: string;
  remind_minutes: number;
  daily_goal_min: number | null;
  weekly_goal_min: number | null;
  streaks_enabled: boolean | null;
  prefers_group: boolean | null;
}

// One row of study_availability.
export interface StudyAvailability {
  id: string;
  student_id: string;
  weekday: number;
  start_time: string;
  end_time: string;
}

// One verified linked account returned by GET /api/v1/account-switcher.
export interface LinkedAccount {
  id: string;
  linked_user_id: string;
  full_name: string;
  email: string | null;
  role: Role;
  status: AccountStatus;
  avatar_url: string | null;
  last_verified_at: string;
  created_at: string;
}

// Response returned by POST /api/v1/account-switcher/switch after live password re-verification.
export interface SwitchAccountResponse {
  user: {
    id: string;
    email: string;
    full_name: string;
    role: Role;
    status: AccountStatus;
  };
  session: {
    access_token: string;
    refresh_token: string;
  };
}

// One day entry in GET /api/v1/me/study-progress last_7_days strip.
export interface StudyProgressDay {
  date: string;
  minutes: number;
}

// Response returned by GET /api/v1/me/study-progress.
export interface StudyProgress {
  current_streak_days: number;
  longest_streak_days: number;
  minutes_this_week: number;
  weekly_goal_minutes: number;
  last_7_days: StudyProgressDay[];
}

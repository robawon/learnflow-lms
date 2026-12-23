// Shared TypeScript types matching docs/openapi.yaml.

// The three user roles in the system.
export type Role = "student" | "instructor" | "admin";

// Possible account statuses.
export type AccountStatus = "active" | "suspended" | "pending" | "rejected";

// Role choice captured at registration (never grants privileges directly).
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

// One row of the instructor_applications table.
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
  role: Role;
  status: AccountStatus;
  requested_role: RequestedRole;
  department: string | null;
  study_year: string | null;
  bio: string | null;
  avatar_url: string | null;
  avatar_signed_url?: string | null;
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
    enrollment_status: string;
    completed_lessons: number;
    total_lessons: number;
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

// One row of the quizzes table.
export interface Quiz {
  id: string;
  course_id: string;
  lesson_id: string | null;
  title: string;
  opens_at: string | null;
  due_at: string | null;
  duration_min: number | null;
  pass_score: number | null;
  max_attempts: number | null;
  shuffle: boolean | null;
}

// Course quiz summary item returned by GET /courses/:id/quizzes.
export interface CourseQuizItem extends Quiz {
  question_count: number;
  attempts_used: number;
  best_score: number | null;
  passed: boolean;
  in_progress_attempt_id: string | null;
}

// One option belonging to a quiz question (is_correct omitted for students).
export interface QuizOption {
  id: string;
  question_id: string;
  label: string;
  is_correct?: boolean;
}

// One quiz question with its answer options.
export interface QuizQuestion {
  id: string;
  quiz_id: string;
  prompt: string;
  position: number;
  options: QuizOption[];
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
  quiz_answers?: Array<{ question_id: string; option_id: string | null }>;
  profiles?: {
    id: string;
    full_name: string;
    email: string | null;
  } | null;
}

// Detailed quiz payload returned by GET /quizzes/:id.
export interface QuizDetail extends Quiz {
  courses?: {
    id: string;
    title: string;
    instructor_id: string;
  } | null;
  questions: QuizQuestion[];
  my_attempts: QuizAttempt[];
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

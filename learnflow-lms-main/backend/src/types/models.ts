export type UserRole = "student" | "instructor" | "admin";
export type AccountStatus = "active" | "suspended" | "pending" | "rejected";
export type RequestedRole = "student" | "instructor";

export interface Profile {
  id: string;
  full_name: string;
  email: string | null;
  role: UserRole;
  status: AccountStatus;
  requested_role: RequestedRole;
  department: string | null;
  study_year: string | null;
  bio: string | null;
  avatar_url: string | null;
  created_at: string;
}

export interface InstructorApplication {
  id: string;
  user_id: string;
  institution: string;
  department: string;
  qualifications: string;
  bio: string;
  reason: string | null;
  cv_path: string | null;
  status: "pending" | "approved" | "rejected";
  review_note: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  created_at: string;
}

export interface PaginationMeta {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

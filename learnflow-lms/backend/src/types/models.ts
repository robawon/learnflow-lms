export type UserRole = "student" | "instructor" | "department_head" | "admin";
export type AccountStatus = "active" | "suspended" | "pending" | "rejected";
export type RequestedRole = "student" | "instructor";

export interface Profile {
  id: string;
  full_name: string;
  email: string | null;
  contact_email?: string | null;
  user_code?: string | null;
  role: UserRole;
  status: AccountStatus;
  requested_role?: RequestedRole;
  department: string | null;
  department_id?: string | null;
  study_year: string | null;
  bio: string | null;
  avatar_url: string | null;
  must_change_password?: boolean;
  created_by?: string | null;
  created_at: string;
}

export interface Department {
  id: string;
  name: string;
  code: string;
  created_at: string;
  updated_at: string;
}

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

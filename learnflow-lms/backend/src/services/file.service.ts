import type { SupabaseClient } from "@supabase/supabase-js";
import type { Profile } from "../types/models";
import { fileRepository } from "../repositories/file.repository";
import { badRequest, forbidden, mapSupabaseError } from "../utils/errors";

// Sanitizes a file name for safe storage object paths.
function sanitizeFileName(name: string): string {
  const cleaned = name.replace(/[^a-zA-Z0-9._-]/g, "_").replace(/^\.+/, "");
  return cleaned || "file";
}

export class FileService {
  // Computes a safe server-generated storage path and returns a signed upload URL.
  async createSignedUpload(
    supabase: SupabaseClient,
    userId: string,
    profile: Profile | undefined,
    params: {
      bucket: "course-materials" | "submissions" | "personal-materials" | "instructor-cvs" | "avatars";
      fileName: string;
      courseId?: string;
      assignmentId?: string;
    }
  ) {
    const safeName = sanitizeFileName(params.fileName);
    const ts = Date.now();
    let path: string;

    switch (params.bucket) {
      case "instructor-cvs": {
        if (!safeName.toLowerCase().endsWith(".pdf")) {
          throw badRequest("CV uploads must be PDF files (.pdf)");
        }
        path = `${userId}/${ts}-${safeName}`;
        break;
      }
      case "avatars":
      case "personal-materials": {
        if (!profile || (params.bucket === "personal-materials" && profile.status !== "active")) {
          throw forbidden("Active account required for personal material uploads");
        }
        path = `${userId}/${ts}-${safeName}`;
        break;
      }
      case "course-materials": {
        if (!profile || profile.status !== "active" || !["instructor", "admin"].includes(profile.role)) {
          throw forbidden("Only active instructors or admins can upload course materials");
        }
        if (!params.courseId) {
          throw badRequest("courseId is required for course-materials uploads");
        }
        path = `${params.courseId}/${ts}-${safeName}`;
        break;
      }
      case "submissions": {
        if (!profile || profile.status !== "active") {
          throw forbidden("Active account required for assignment submissions");
        }
        if (!params.assignmentId) {
          throw badRequest("assignmentId is required for submissions uploads");
        }
        path = `${params.assignmentId}/${userId}/${ts}-${safeName}`;
        break;
      }
    }

    const { data, error } = await fileRepository.createSignedUploadUrl(supabase, params.bucket, path);
    if (error || !data) {
      throw mapSupabaseError(error, "Could not create signed upload URL");
    }

    return {
      bucket: params.bucket,
      path: data.path,
      token: data.token,
      signedUrl: data.signedUrl,
    };
  }

  // Creates a temporary signed download URL for an authorized storage object.
  async createSignedDownload(
    supabase: SupabaseClient,
    bucket: string,
    path: string,
    expiresIn = 3600
  ) {
    if (path.includes("..")) {
      throw badRequest("Invalid storage path");
    }

    const { data, error } = await fileRepository.createSignedDownloadUrl(supabase, bucket, path, expiresIn);
    if (error || !data) {
      throw mapSupabaseError(error, "Could not create signed download URL");
    }
    return { signedUrl: data.signedUrl };
  }
}

export const fileService = new FileService();

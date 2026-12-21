import type { SupabaseClient } from "@supabase/supabase-js";

export class FileRepository {
  // Creates a signed upload URL for a storage object path.
  async createSignedUploadUrl(supabase: SupabaseClient, bucket: string, path: string) {
    return supabase.storage.from(bucket).createSignedUploadUrl(path);
  }

  // Creates a temporary signed download URL for a private storage object.
  async createSignedDownloadUrl(supabase: SupabaseClient, bucket: string, path: string, expiresIn = 3600) {
    return supabase.storage.from(bucket).createSignedUrl(path, expiresIn);
  }

  // Removes one or more storage objects from a bucket.
  async removeObjects(supabase: SupabaseClient, bucket: string, paths: string[]) {
    return supabase.storage.from(bucket).remove(paths);
  }
}

export const fileRepository = new FileRepository();

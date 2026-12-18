import type { SupabaseClient } from "@supabase/supabase-js";
import { discussionRepository } from "../repositories/discussion.repository";
import { badRequest, mapSupabaseError, notFound } from "../utils/errors";
import { buildPaginationMeta } from "../utils/pagination";

export class DiscussionService {
  // Lists discussion posts for a course along with course summary.
  async listCourseDiscussions(
    supabase: SupabaseClient,
    courseId: string,
    params: { page: number; pageSize: number; q?: string; reportedOnly?: boolean }
  ) {
    const [courseRes, postsRes] = await Promise.all([
      discussionRepository.findCourseSummary(supabase, courseId),
      discussionRepository.listByCourse(supabase, courseId, params),
    ]);

    if (courseRes.error || !courseRes.data) {
      throw notFound("Course not found");
    }
    if (postsRes.error) {
      throw mapSupabaseError(postsRes.error, "Could not load course discussions");
    }

    const items = postsRes.data ?? [];
    return {
      course: courseRes.data,
      data: items,
      meta: buildPaginationMeta(params.page, params.pageSize, postsRes.count ?? items.length),
    };
  }

  // Lists discussion posts for a study group.
  async listGroupDiscussions(
    supabase: SupabaseClient,
    groupId: string,
    params: { page: number; pageSize: number; q?: string }
  ) {
    const { data, count, error } = await discussionRepository.listByGroup(supabase, groupId, params);
    if (error) {
      throw mapSupabaseError(error, "Could not load group discussions");
    }
    const items = data ?? [];
    return {
      data: items,
      meta: buildPaginationMeta(params.page, params.pageSize, count ?? items.length),
    };
  }

  // Posts a message or reply in a course discussion.
  async createCoursePost(
    supabase: SupabaseClient,
    courseId: string,
    authorId: string,
    payload: { body: string; parent_id?: string | null }
  ) {
    const { data, error } = await discussionRepository.create(supabase, {
      course_id: courseId,
      author_id: authorId,
      body: payload.body,
      parent_id: payload.parent_id ?? null,
    });
    if (error || !data) {
      throw mapSupabaseError(error, "Could not post message");
    }
    return data;
  }

  // Posts a message or reply in a study group discussion.
  async createGroupPost(
    supabase: SupabaseClient,
    groupId: string,
    authorId: string,
    payload: { body: string; parent_id?: string | null }
  ) {
    const { data, error } = await discussionRepository.create(supabase, {
      group_id: groupId,
      author_id: authorId,
      body: payload.body,
      parent_id: payload.parent_id ?? null,
    });
    if (error || !data) {
      throw mapSupabaseError(error, "Could not post message to study group");
    }
    return data;
  }

  // Updates or moderates a discussion post.
  async updatePost(
    supabase: SupabaseClient,
    postId: string,
    payload: { body?: string; reported?: boolean }
  ) {
    const { data, error } = await discussionRepository.update(supabase, postId, payload);
    if (error || !data) {
      throw mapSupabaseError(error, "Could not update discussion post");
    }
    return data;
  }

  // Reports a post for instructor/admin moderation.
  async reportPost(supabase: SupabaseClient, postId: string) {
    const { data, error } = await discussionRepository.report(supabase, postId);
    if (error || !data) {
      throw badRequest(error?.message ?? "Could not report post");
    }
    return data;
  }

  // Deletes a discussion post.
  async deletePost(supabase: SupabaseClient, postId: string) {
    const { error } = await discussionRepository.deleteById(supabase, postId);
    if (error) {
      throw mapSupabaseError(error, "Could not delete discussion post");
    }
  }
}

export const discussionService = new DiscussionService();

import type { SupabaseClient } from "@supabase/supabase-js";
import { discussionRepository } from "../repositories/discussion.repository";
import { studyGroupRepository } from "../repositories/studyGroup.repository";
import { mapSupabaseError, notFound } from "../utils/errors";
import { buildPaginationMeta } from "../utils/pagination";

export class StudyGroupService {
  // Lists accessible study groups with member counts and viewer membership status.
  async list(
    supabase: SupabaseClient,
    viewerId: string,
    params: { page: number; pageSize: number; courseId?: string; mineOnly?: boolean; q?: string }
  ) {
    const { data, count, error } = await studyGroupRepository.list(supabase, params);
    if (error) {
      throw mapSupabaseError(error, "Could not load study groups");
    }

    let items = (data ?? []).map((g: Record<string, unknown>) => {
      const members = (g.study_group_members as Array<{ student_id: string }> | undefined) ?? [];
      const isOwner = g.owner_id === viewerId;
      const isMember = isOwner || members.some((m) => m.student_id === viewerId);
      return {
        ...g,
        member_count: members.length || (isOwner ? 1 : 0),
        is_member: isMember,
      };
    });

    if (params.mineOnly) {
      items = items.filter((g) => g.is_member);
    }

    return {
      data: items,
      meta: buildPaginationMeta(params.page, params.pageSize, params.mineOnly ? items.length : count ?? items.length),
    };
  }

  // Returns one study group with its members and discussion posts (owner is always treated as a member).
  async getDetail(supabase: SupabaseClient, groupId: string, viewerId: string) {
    const [groupRes, postsRes] = await Promise.all([
      studyGroupRepository.findById(supabase, groupId),
      discussionRepository
        .listByGroup(supabase, groupId, { page: 1, pageSize: 50 })
        .catch(() => ({ data: [] as unknown[], error: null })),
    ]);

    if (groupRes.error || !groupRes.data) {
      throw notFound("Study group not found");
    }

    const group = groupRes.data as Record<string, unknown>;
    const members = (group.study_group_members as Array<{ student_id: string }> | undefined) ?? [];
    const isOwner = group.owner_id === viewerId;
    const isMember = isOwner || members.some((m) => m.student_id === viewerId);

    return {
      ...group,
      member_count: members.length || (isOwner ? 1 : 0),
      is_member: isMember,
      posts: postsRes.data ?? [],
    };
  }

  // Creates a study group owned by the verified token user.
  async create(
    supabase: SupabaseClient,
    ownerId: string,
    payload: { name: string; goal?: string | null; course_id?: string | null }
  ) {
    const { data, error } = await studyGroupRepository.create(supabase, {
      owner_id: ownerId,
      name: payload.name,
      goal: payload.goal ?? null,
      course_id: payload.course_id ?? null,
    });
    if (error || !data) {
      throw mapSupabaseError(error, "Could not create study group");
    }
    // Best-effort owner membership insert in case the on_study_group_created trigger is absent.
    try {
      await studyGroupRepository.join(supabase, data.id, ownerId);
    } catch {
      // Ignore duplicate membership errors when the database trigger already added the owner.
    }
    return data;
  }

  // Deletes a study group.
  async deleteGroup(supabase: SupabaseClient, groupId: string) {
    const { error } = await studyGroupRepository.deleteById(supabase, groupId);
    if (error) {
      throw mapSupabaseError(error, "Could not delete study group");
    }
  }

  // Joins the authenticated user to a study group.
  async join(supabase: SupabaseClient, groupId: string, studentId: string) {
    const { data, error } = await studyGroupRepository.join(supabase, groupId, studentId);
    if (error || !data) {
      throw mapSupabaseError(error, "Could not join study group");
    }
    return data;
  }

  // Leaves a study group.
  async leave(supabase: SupabaseClient, groupId: string, studentId: string) {
    const { error } = await studyGroupRepository.leave(supabase, groupId, studentId);
    if (error) {
      throw mapSupabaseError(error, "Could not leave study group");
    }
  }
}

export const studyGroupService = new StudyGroupService();

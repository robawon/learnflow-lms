import { NextFunction, Response } from "express";
import type { AuthenticatedRequest } from "../middleware/auth";
import { discussionService } from "../services/discussion.service";

// Controller: lists paginated discussion posts for a course with optional search and reported filter.
export async function listCourseDiscussions(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const { page, pageSize, q, reportedOnly } = req.query as unknown as {
      page: number;
      pageSize: number;
      q?: string;
      reportedOnly?: boolean;
    };
    const result = await discussionService.listCourseDiscussions(req.supabase!, String(req.params.id), {
      page,
      pageSize,
      q,
      reportedOnly,
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
}

// Controller: creates a new course discussion post or reply from the verified user token.
export async function createCourseDiscussion(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const data = await discussionService.createCoursePost(
      req.supabase!,
      String(req.params.id),
      req.user!.id,
      req.body
    );
    res.status(201).json({ data });
  } catch (err) {
    next(err);
  }
}

// Controller: lists paginated discussion posts for a study group.
export async function listGroupDiscussions(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const { page, pageSize, q } = req.query as unknown as { page: number; pageSize: number; q?: string };
    const result = await discussionService.listGroupDiscussions(req.supabase!, String(req.params.id), {
      page,
      pageSize,
      q,
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
}

// Controller: creates a new discussion post or reply inside a study group.
export async function createGroupDiscussion(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const data = await discussionService.createGroupPost(
      req.supabase!,
      String(req.params.id),
      req.user!.id,
      req.body
    );
    res.status(201).json({ data });
  } catch (err) {
    next(err);
  }
}

// Controller: edits or moderates a discussion post.
export async function updateDiscussionPost(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const data = await discussionService.updatePost(req.supabase!, String(req.params.id), req.body);
    res.json({ data });
  } catch (err) {
    next(err);
  }
}

// Controller: reports a discussion post for instructor/admin moderation.
export async function reportDiscussionPost(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const data = await discussionService.reportPost(req.supabase!, String(req.params.id));
    res.json({ data });
  } catch (err) {
    next(err);
  }
}

// Controller: deletes a discussion post.
export async function deleteDiscussionPost(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    await discussionService.deletePost(req.supabase!, String(req.params.id));
    res.status(204).send();
  } catch (err) {
    next(err);
  }
}

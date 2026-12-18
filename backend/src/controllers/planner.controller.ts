import { NextFunction, Response } from "express";
import type { AuthenticatedRequest } from "../middleware/auth";
import { plannerService } from "../services/planner.service";

// Controller: lists study methods with pagination and optional search filter.
export async function listStudyMethods(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const { page, pageSize, q } = req.query as unknown as {
      page: number;
      pageSize: number;
      q?: string;
    };
    const result = await plannerService.listMethods(req.supabase!, { page, pageSize, q });
    res.json(result);
  } catch (err) {
    next(err);
  }
}

// Controller: evaluates database rules to suggest top study methods for a student's situation.
export async function suggestMethods(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const suggestions = await plannerService.suggest(req.supabase!, req.body);
    res.json({ data: suggestions });
  } catch (err) {
    next(err);
  }
}

// Controller: lists the current student's study sessions with pagination and filtering.
export async function listMySessions(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const { page, pageSize, q, status, courseId } = req.query as unknown as {
      page: number;
      pageSize: number;
      q?: string;
      status?: string;
      courseId?: string;
    };
    const result = await plannerService.listMySessions(req.supabase!, req.user!.id, {
      page,
      pageSize,
      q,
      status,
      courseId,
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
}

// Controller: plans a new study session with optional automatic study method selection.
export async function createSession(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const data = await plannerService.createSession(req.supabase!, req.user!.id, req.body);
    res.status(201).json({ data });
  } catch (err) {
    next(err);
  }
}

// Controller: gets a single study session with signed material URLs and attachable course materials.
export async function getSessionDetail(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const data = await plannerService.getSessionDetail(req.supabase!, String(req.params.id));
    res.json({ data });
  } catch (err) {
    next(err);
  }
}

// Controller: marks a study session finished/partial and optionally records method feedback.
export async function finishSession(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const data = await plannerService.finishSession(
      req.supabase!,
      req.user!.id,
      String(req.params.id),
      req.body
    );
    res.json({ data });
  } catch (err) {
    next(err);
  }
}

// Controller: reschedules a missed or planned session into a new planned session.
export async function rescheduleSession(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const data = await plannerService.rescheduleSession(
      req.supabase!,
      req.user!.id,
      String(req.params.id),
      req.body.planned_start
    );
    res.status(201).json({ data });
  } catch (err) {
    next(err);
  }
}

// Controller: marks a study session as missed.
export async function markMissed(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const data = await plannerService.markMissed(req.supabase!, String(req.params.id));
    res.json({ data });
  } catch (err) {
    next(err);
  }
}

// Controller: deletes a study session.
export async function deleteSession(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    await plannerService.deleteSession(req.supabase!, String(req.params.id));
    res.status(204).send();
  } catch (err) {
    next(err);
  }
}

// Controller: attaches an existing course or personal material to a study session.
export async function attachMaterial(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const data = await plannerService.attachMaterial(req.supabase!, String(req.params.id), req.body);
    res.status(201).json({ data });
  } catch (err) {
    next(err);
  }
}

// Controller: detaches a material attachment from a study session.
export async function detachMaterial(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    await plannerRepositoryOrServiceDetach(req);
    res.status(204).send();
  } catch (err) {
    next(err);
  }
}

async function plannerRepositoryOrServiceDetach(req: AuthenticatedRequest) {
  await plannerService.detachMaterial(req.supabase!, String(req.params.id));
}

// Controller: lists the student's personal uploaded materials with signed URLs.
export async function listPersonalMaterials(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const { page, pageSize, q, courseId } = req.query as unknown as {
      page: number;
      pageSize: number;
      q?: string;
      courseId?: string;
    };
    const result = await plannerService.listPersonalMaterials(req.supabase!, req.user!.id, {
      page,
      pageSize,
      q,
      courseId,
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
}

// Controller: creates a personal material metadata entry and optionally attaches it to a session.
export async function createPersonalMaterial(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const data = await plannerService.createPersonalMaterial(req.supabase!, req.user!.id, req.body);
    res.status(201).json({ data });
  } catch (err) {
    next(err);
  }
}

// Controller: lists the student's personal study tasks.
export async function listStudyTasks(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const { page, pageSize, q, status, courseId } = req.query as unknown as {
      page: number;
      pageSize: number;
      q?: string;
      status?: string;
      courseId?: string;
    };
    const result = await plannerService.listStudyTasks(req.supabase!, req.user!.id, {
      page,
      pageSize,
      q,
      status,
      courseId,
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
}

// Controller: creates a new personal study task.
export async function createStudyTask(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const data = await plannerService.createStudyTask(req.supabase!, req.user!.id, req.body);
    res.status(201).json({ data });
  } catch (err) {
    next(err);
  }
}

// Controller: updates an existing study task.
export async function updateStudyTask(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const data = await plannerService.updateStudyTask(req.supabase!, String(req.params.id), req.body);
    res.json({ data });
  } catch (err) {
    next(err);
  }
}

// Controller: deletes a study task.
export async function deleteStudyTask(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    await plannerService.deleteStudyTask(req.supabase!, String(req.params.id));
    res.status(204).send();
  } catch (err) {
    next(err);
  }
}

// Controller: gets the student's planner preferences and weekly study goal.
export async function getPreferences(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const data = await plannerService.getPreferences(req.supabase!, req.user!.id);
    res.json({ data });
  } catch (err) {
    next(err);
  }
}

// Controller: updates the student's planner preferences and weekly study goal.
export async function upsertPreferences(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const data = await plannerService.upsertPreferences(req.supabase!, req.user!.id, req.body);
    res.json({ data });
  } catch (err) {
    next(err);
  }
}

// Controller: deletes one of the student's personal uploaded materials.
export async function deletePersonalMaterial(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    await plannerService.deletePersonalMaterial(req.supabase!, String(req.params.id));
    res.status(204).send();
  } catch (err) {
    next(err);
  }
}

// Controller: lists the student's weekly study availability slots.
export async function listAvailability(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const { page, pageSize, weekday } = req.query as unknown as {
      page: number;
      pageSize: number;
      weekday?: number;
    };
    const result = await plannerService.listAvailability(req.supabase!, req.user!.id, {
      page,
      pageSize,
      weekday,
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
}

// Controller: creates a weekly study availability window.
export async function createAvailability(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const data = await plannerService.createAvailability(req.supabase!, req.user!.id, req.body);
    res.status(201).json({ data });
  } catch (err) {
    next(err);
  }
}

// Controller: deletes a weekly study availability window.
export async function deleteAvailability(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    await plannerService.deleteAvailability(req.supabase!, String(req.params.id));
    res.status(204).send();
  } catch (err) {
    next(err);
  }
}


/**
 * Assignment routes.
 * POST /tasks/:taskId/assignees - assign user
 * DELETE /tasks/:taskId/assignees/:userId - remove assignment
 * GET /tasks/:taskId/assignees - list assignees
 */

import { Router, type Response } from 'express';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.js';
import { getPool } from '../db.js';
import { appendActivity } from '../activity.js';
import { appendToOutbox } from '@taskflow/shared';

const router = Router();

// Helper: verify task access
async function verifyTaskAccess(taskId: string, authHeader: string): Promise<{ allowed: boolean; boardId?: string }> {
  const pool = getPool();

  const taskResult = await pool.query(
    `SELECT id, board_id FROM tasks WHERE id = $1 AND deleted_at IS NULL`,
    [taskId]
  );

  if (taskResult.rows.length === 0) {
    return { allowed: false };
  }

  const boardId = taskResult.rows[0].board_id;
  const boardUrl = process.env.BOARD_SERVICE_URL || 'http://board:3003';

  try {
    const response = await fetch(`${boardUrl}/boards/${boardId}`, {
      headers: { 'Authorization': authHeader },
    });

    return { allowed: response.ok, boardId };
  } catch {
    return { allowed: false };
  }
}

// POST /tasks/:taskId/assignees - Assign user
router.post('/tasks/:taskId/assignees', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const taskId = String(req.params.taskId);
    const { userId } = req.body;
    const authHeader = req.headers.authorization || '';

    if (!userId) {
      res.status(400).json({ error: 'userId is required' });
      return;
    }

    const access = await verifyTaskAccess(taskId, authHeader);
    if (!access.allowed) {
      res.status(404).json({ error: 'Task not found' });
      return;
    }

    const pool = getPool();

    // Check if already assigned
    const existingResult = await pool.query(
      `SELECT id FROM task_assignees WHERE task_id = $1 AND user_id = $2`,
      [taskId, userId]
    );

    if (existingResult.rows.length > 0) {
      res.status(409).json({ error: 'User already assigned' });
      return;
    }

    await pool.query(
      `INSERT INTO task_assignees (task_id, user_id) VALUES ($1, $2)`,
      [taskId, userId]
    );

    // Append activity log
    await appendActivity({
      taskId,
      actorId: req.user!.sub,
      eventType: 'task.assigned',
      payload: { assigneeUserId: userId },
    });

    // Publish task.assigned event
    console.log(JSON.stringify({
      event: 'task.assigned',
      payload: { taskId, boardId: access.boardId, assigneeUserId: userId },
      timestamp: new Date().toISOString(),
    }));

    // Append to outbox for async consumers (ADR-004)
    await appendToOutbox(getPool(), {
      eventType: 'task.assigned',
      payload: {
        taskId,
        boardId: access.boardId,
        assigneeId: userId,
        assignedBy: req.user!.sub,
      },
    });

    res.status(201).json({ message: 'User assigned' });
  } catch (error) {
    console.error('Assign user error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// DELETE /tasks/:taskId/assignees/:userId - Remove assignment
router.delete('/tasks/:taskId/assignees/:userId', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const taskId = String(req.params.taskId);
    const userId = String(req.params.userId);
    const authHeader = req.headers.authorization || '';

    const access = await verifyTaskAccess(taskId, authHeader);
    if (!access.allowed) {
      res.status(404).json({ error: 'Task not found' });
      return;
    }

    const pool = getPool();

    const result = await pool.query(
      `DELETE FROM task_assignees WHERE task_id = $1 AND user_id = $2`,
      [taskId, userId]
    );

    if (result.rowCount === 0) {
      res.status(404).json({ error: 'Assignment not found' });
      return;
    }

    res.json({ message: 'Assignment removed' });
  } catch (error) {
    console.error('Remove assignment error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /tasks/:taskId/assignees - List assignees
router.get('/tasks/:taskId/assignees', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const taskId = String(req.params.taskId);
    const authHeader = req.headers.authorization || '';

    const access = await verifyTaskAccess(taskId, authHeader);
    if (!access.allowed) {
      res.status(404).json({ error: 'Task not found' });
      return;
    }

    const pool = getPool();

    const result = await pool.query(
      `SELECT user_id, assigned_at FROM task_assignees WHERE task_id = $1`,
      [taskId]
    );

    res.json(result.rows.map((r: any) => ({
      userId: r.user_id,
      assignedAt: r.assigned_at,
    })));
  } catch (error) {
    console.error('List assignees error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;

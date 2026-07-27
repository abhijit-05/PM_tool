/**
 * Activity log routes.
 * GET /tasks/:taskId/activity - list activity entries
 */

import { Router, type Response } from 'express';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.js';
import { getPool } from '../db.js';

const router = Router();

// Helper: verify task access
async function verifyTaskAccess(taskId: string, authHeader: string): Promise<boolean> {
  const pool = getPool();
  const taskResult = await pool.query(
    `SELECT id, board_id FROM tasks WHERE id = $1 AND deleted_at IS NULL`,
    [taskId]
  );
  if (taskResult.rows.length === 0) return false;
  const boardId = taskResult.rows[0].board_id;
  const boardUrl = process.env.BOARD_SERVICE_URL || 'http://board:3003';
  try {
    const response = await fetch(`${boardUrl}/boards/${boardId}`, {
      headers: { 'Authorization': authHeader },
    });
    return response.ok;
  } catch {
    return false;
  }
}

// GET /tasks/:taskId/activity - List activity
router.get('/tasks/:taskId/activity', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const taskId = String(req.params.taskId);
    const authHeader = req.headers.authorization || '';

    const allowed = await verifyTaskAccess(taskId, authHeader);
    if (!allowed) {
      res.status(404).json({ error: 'Task not found' });
      return;
    }

    const pool = getPool();
    const result = await pool.query(
      `SELECT id, actor_id, event_type, payload_json, created_at
       FROM activity_log
       WHERE task_id = $1
       ORDER BY created_at DESC`,
      [taskId]
    );

    res.json(result.rows.map((r: any) => ({
      id: r.id,
      actorId: r.actor_id,
      eventType: r.event_type,
      payload: r.payload_json,
      createdAt: r.created_at,
    })));
  } catch (error) {
    console.error('List activity error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;

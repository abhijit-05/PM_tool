/**
 * Comment routes.
 * POST /tasks/:taskId/comments - add comment
 * PATCH /comments/:commentId - edit comment (author only)
 * DELETE /comments/:commentId - delete comment (author only)
 * GET /tasks/:taskId/comments - list comments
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
  if (taskResult.rows.length === 0) return { allowed: false };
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

// Parse @mentions from comment body
function parseMentions(body: string): string[] {
  const mentionRegex = /@(\w+)/g;
  const mentions: string[] = [];
  let match;
  while ((match = mentionRegex.exec(body)) !== null) {
    mentions.push(match[1]);
  }
  return mentions;
}

// POST /tasks/:taskId/comments - Add comment
router.post('/tasks/:taskId/comments', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = req.user!.sub;
    const taskId = String(req.params.taskId);
    const { body } = req.body;
    const authHeader = req.headers.authorization || '';

    if (!body || typeof body !== 'string' || body.trim().length === 0) {
      res.status(400).json({ error: 'Comment body is required' });
      return;
    }

    const access = await verifyTaskAccess(taskId, authHeader);
    if (!access.allowed) {
      res.status(404).json({ error: 'Task not found' });
      return;
    }

    const pool = getPool();
    const result = await pool.query(
      `INSERT INTO comments (task_id, author_id, body)
       VALUES ($1, $2, $3)
       RETURNING id, body, created_at`,
      [taskId, userId, body.trim()]
    );

    const comment = result.rows[0];

    // Parse mentions
    const mentions = parseMentions(body);

    // Append activity log
    await appendActivity({
      taskId,
      actorId: userId,
      eventType: 'comment.added',
      payload: { commentId: comment.id, mentions },
    });

    // Publish task.commented event
    console.log(JSON.stringify({
      event: 'task.commented',
      payload: { taskId, commentId: comment.id, authorId: userId, mentions },
      timestamp: new Date().toISOString(),
    }));

    // Append to outbox for async consumers (ADR-004)
    await appendToOutbox(getPool(), {
      eventType: 'task.commented',
      payload: { taskId, commentId: comment.id, authorId: userId, mentions, bodyExcerpt: body.trim().slice(0, 500) },
    });

    res.status(201).json({
      id: comment.id,
      taskId,
      authorId: userId,
      body: comment.body,
      createdAt: comment.created_at,
    });
  } catch (error) {
    console.error('Add comment error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// PATCH /comments/:commentId - Edit comment (author only)
router.patch('/comments/:commentId', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = req.user!.sub;
    const commentId = String(req.params.commentId);
    const { body } = req.body;

    if (!body || typeof body !== 'string' || body.trim().length === 0) {
      res.status(400).json({ error: 'Comment body is required' });
      return;
    }

    const pool = getPool();
    const result = await pool.query(
      `UPDATE comments SET body = $1, edited_at = NOW()
       WHERE id = $2 AND author_id = $3 AND deleted_at IS NULL
       RETURNING id`,
      [body.trim(), commentId, userId]
    );

    if (result.rows.length === 0) {
      res.status(404).json({ error: 'Comment not found' });
      return;
    }

    res.json({ message: 'Comment updated' });
  } catch (error) {
    console.error('Edit comment error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// DELETE /comments/:commentId - Delete comment (author only)
router.delete('/comments/:commentId', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = req.user!.sub;
    const commentId = String(req.params.commentId);

    const pool = getPool();
    const result = await pool.query(
      `UPDATE comments SET deleted_at = NOW()
       WHERE id = $1 AND author_id = $2 AND deleted_at IS NULL
       RETURNING id`,
      [commentId, userId]
    );

    if (result.rows.length === 0) {
      res.status(404).json({ error: 'Comment not found' });
      return;
    }

    res.json({ message: 'Comment deleted' });
  } catch (error) {
    console.error('Delete comment error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /tasks/:taskId/comments - List comments
router.get('/tasks/:taskId/comments', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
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
      `SELECT id, author_id, body, edited_at, created_at
       FROM comments
       WHERE task_id = $1 AND deleted_at IS NULL
       ORDER BY created_at ASC`,
      [taskId]
    );

    res.json(result.rows.map((r: any) => ({
      id: r.id,
      authorId: r.author_id,
      body: r.body,
      editedAt: r.edited_at,
      createdAt: r.created_at,
    })));
  } catch (error) {
    console.error('List comments error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;

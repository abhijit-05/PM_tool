/**
 * Task CRUD routes.
 * Board-scoped: POST /boards/:boardId/tasks, GET /boards/:boardId/tasks
 * Task-scoped: GET /tasks/:id, PATCH /tasks/:id, DELETE /tasks/:id
 * Status: PATCH /tasks/:id/move
 */

import { Router, type Response } from 'express';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.js';
import { requireBoardMembership, type BoardMembershipRequest } from '../middleware/membership.js';
import { getPool } from '../db.js';
import { appendActivity } from '../activity.js';
import { appendToOutbox } from '@taskflow/shared';

const router = Router();

// POST /boards/:boardId/tasks - Create task
router.post('/boards/:boardId/tasks', requireAuth, requireBoardMembership, async (req: BoardMembershipRequest, res: Response) => {
  try {
    const userId = req.user!.sub;
    const boardId = String(req.params.boardId);
    const { title, description, columnId, priority, dueDate } = req.body;

    if (!title || typeof title !== 'string' || title.trim().length === 0) {
      res.status(400).json({ error: 'Task title is required' });
      return;
    }

    const pool = getPool();

    // Determine column: use provided columnId or first column of the board
    let targetColumnId = columnId;
    if (!targetColumnId) {
      const firstColResult = await pool.query(
        `SELECT id FROM columns WHERE board_id = $1 ORDER BY position ASC LIMIT 1`,
        [boardId]
      );
      if (firstColResult.rows.length === 0) {
        res.status(400).json({ error: 'Board has no columns' });
        return;
      }
      targetColumnId = firstColResult.rows[0].id;
    } else {
      // Verify column belongs to this board
      const colResult = await pool.query(
        `SELECT id FROM columns WHERE id = $1 AND board_id = $2`,
        [targetColumnId, boardId]
      );
      if (colResult.rows.length === 0) {
        res.status(400).json({ error: 'Column does not belong to this board' });
        return;
      }
    }

    const result = await pool.query(
      `INSERT INTO tasks (board_id, column_id, title, description, priority, due_date, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING id, title, description, priority, due_date, created_by, created_at, updated_at`,
      [boardId, targetColumnId, title.trim(), description || null, priority || 'medium', dueDate || null, userId]
    );

    const task = result.rows[0];

    // Append activity log
    await appendActivity({
      taskId: task.id,
      actorId: userId,
      eventType: 'task.created',
      payload: { title: task.title, columnId: targetColumnId },
    });

    res.status(201).json({
      id: task.id,
      boardId,
      columnId: targetColumnId,
      title: task.title,
      description: task.description,
      priority: task.priority,
      dueDate: task.due_date,
      createdBy: task.created_by,
      createdAt: task.created_at,
      updatedAt: task.updated_at,
    });
  } catch (error) {
    console.error('Create task error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /boards/:boardId/tasks - List tasks on board
router.get('/boards/:boardId/tasks', requireAuth, requireBoardMembership, async (req: BoardMembershipRequest, res: Response) => {
  try {
    const boardId = String(req.params.boardId);
    const { columnId } = req.query;
    const pool = getPool();

    let query = `SELECT id, column_id, title, description, priority, due_date, created_by, created_at, updated_at
                 FROM tasks WHERE board_id = $1 AND deleted_at IS NULL`;
    const params: any[] = [boardId];

    if (columnId) {
      query += ` AND column_id = $2`;
      params.push(String(columnId));
    }

    query += ` ORDER BY created_at DESC`;

    const result = await pool.query(query, params);

    res.json(result.rows.map(r => ({
      id: r.id,
      columnId: r.column_id,
      title: r.title,
      description: r.description,
      priority: r.priority,
      dueDate: r.due_date,
      createdBy: r.created_by,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    })));
  } catch (error) {
    console.error('List tasks error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /tasks/:id - Get task by ID
router.get('/tasks/:id', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const taskId = String(req.params.id);
    const pool = getPool();

    const taskResult = await pool.query(
      `SELECT id, board_id, column_id, title, description, priority, due_date, created_by, created_at, updated_at
       FROM tasks WHERE id = $1 AND deleted_at IS NULL`,
      [taskId]
    );

    if (taskResult.rows.length === 0) {
      res.status(404).json({ error: 'Task not found' });
      return;
    }

    const task = taskResult.rows[0];

    // Verify board access
    const boardUrl = process.env.BOARD_SERVICE_URL || 'http://board:3003';
    const boardResponse = await fetch(`${boardUrl}/boards/${task.board_id}`, {
      headers: { 'Authorization': req.headers.authorization || '' },
    });

    if (!boardResponse.ok) {
      res.status(404).json({ error: 'Task not found' });
      return;
    }

    // Fetch assignees
    const assigneesResult = await pool.query(
      `SELECT user_id, assigned_at FROM task_assignees WHERE task_id = $1`,
      [taskId]
    );

    // Fetch labels
    const labelsResult = await pool.query(
      `SELECT l.id, l.name, l.color FROM labels l
       JOIN task_labels tl ON l.id = tl.label_id
       WHERE tl.task_id = $1`,
      [taskId]
    );

    res.json({
      id: task.id,
      boardId: task.board_id,
      columnId: task.column_id,
      title: task.title,
      description: task.description,
      priority: task.priority,
      dueDate: task.due_date,
      createdBy: task.created_by,
      createdAt: task.created_at,
      updatedAt: task.updated_at,
      assignees: assigneesResult.rows.map((a: any) => ({ userId: a.user_id, assignedAt: a.assigned_at })),
      labels: labelsResult.rows.map((l: any) => ({ id: l.id, name: l.name, color: l.color })),
    });
  } catch (error) {
    console.error('Get task error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// PATCH /tasks/:id - Update task
router.patch('/tasks/:id', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const taskId = String(req.params.id);
    const { title, description, priority, dueDate } = req.body;
    const pool = getPool();

    const taskResult = await pool.query(
      `SELECT id, board_id FROM tasks WHERE id = $1 AND deleted_at IS NULL`,
      [taskId]
    );

    if (taskResult.rows.length === 0) {
      res.status(404).json({ error: 'Task not found' });
      return;
    }

    const task = taskResult.rows[0];

    // Verify board access
    const boardUrl = process.env.BOARD_SERVICE_URL || 'http://board:3003';
    const boardResponse = await fetch(`${boardUrl}/boards/${task.board_id}`, {
      headers: { 'Authorization': req.headers.authorization || '' },
    });

    if (!boardResponse.ok) {
      res.status(404).json({ error: 'Task not found' });
      return;
    }

    const updates: string[] = [];
    const params: any[] = [];
    let paramIndex = 1;

    if (title !== undefined) {
      if (typeof title !== 'string' || title.trim().length === 0) {
        res.status(400).json({ error: 'Task title cannot be empty' });
        return;
      }
      updates.push(`title = $${paramIndex++}`);
      params.push(title.trim());
    }

    if (description !== undefined) {
      updates.push(`description = $${paramIndex++}`);
      params.push(description);
    }

    if (priority !== undefined) {
      if (!['low', 'medium', 'high', 'urgent'].includes(priority)) {
        res.status(400).json({ error: 'Invalid priority' });
        return;
      }
      updates.push(`priority = $${paramIndex++}`);
      params.push(priority);
    }

    if (dueDate !== undefined) {
      updates.push(`due_date = $${paramIndex++}`);
      params.push(dueDate);
    }

    if (updates.length === 0) {
      res.status(400).json({ error: 'No fields to update' });
      return;
    }

    updates.push(`updated_at = NOW()`);
    params.push(taskId);

    await pool.query(
      `UPDATE tasks SET ${updates.join(', ')} WHERE id = $${paramIndex}`,
      params
    );

    // Append activity log for due date changes
    if (dueDate !== undefined) {
      await appendActivity({
        taskId,
        actorId: req.user!.sub,
        eventType: 'task.due_date_changed',
        payload: { dueDate },
      });
    }

    res.json({ message: 'Task updated' });
  } catch (error) {
    console.error('Update task error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// PATCH /tasks/:id/move - Move task to different column
router.patch('/tasks/:id/move', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const taskId = String(req.params.id);
    const { columnId } = req.body;
    const pool = getPool();

    if (!columnId) {
      res.status(400).json({ error: 'columnId is required' });
      return;
    }

    const taskResult = await pool.query(
      `SELECT id, board_id, column_id FROM tasks WHERE id = $1 AND deleted_at IS NULL`,
      [taskId]
    );

    if (taskResult.rows.length === 0) {
      res.status(404).json({ error: 'Task not found' });
      return;
    }

    const task = taskResult.rows[0];
    const oldColumnId = task.column_id;

    // Verify board access
    const boardUrl = process.env.BOARD_SERVICE_URL || 'http://board:3003';
    const boardResponse = await fetch(`${boardUrl}/boards/${task.board_id}`, {
      headers: { 'Authorization': req.headers.authorization || '' },
    });

    if (!boardResponse.ok) {
      res.status(404).json({ error: 'Task not found' });
      return;
    }

    // Verify target column belongs to same board
    const colResult = await pool.query(
      `SELECT id FROM columns WHERE id = $1 AND board_id = $2`,
      [columnId, task.board_id]
    );

    if (colResult.rows.length === 0) {
      res.status(400).json({ error: 'Column does not belong to this board' });
      return;
    }

    if (oldColumnId === columnId) {
      res.json({ message: 'Task already in this column' });
      return;
    }

    await pool.query(
      `UPDATE tasks SET column_id = $1, updated_at = NOW() WHERE id = $2`,
      [columnId, taskId]
    );

    // Append activity log
    await appendActivity({
      taskId,
      actorId: req.user!.sub,
      eventType: 'task.status_changed',
      payload: { oldColumnId, newColumnId: columnId },
    });

    // Publish task.status_changed event
    console.log(JSON.stringify({
      event: 'task.status_changed',
      payload: { taskId, boardId: task.board_id, oldColumnId, newColumnId: columnId },
      timestamp: new Date().toISOString(),
    }));

    // Append to outbox for async consumers (ADR-004)
    await appendToOutbox(getPool(), {
      eventType: 'task.status_changed',
      payload: { taskId, boardId: task.board_id, oldColumnId, newColumnId: columnId },
    });

    res.json({ message: 'Task moved' });
  } catch (error) {
    console.error('Move task error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// DELETE /tasks/:id - Soft-delete task
router.delete('/tasks/:id', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const taskId = String(req.params.id);
    const pool = getPool();

    const taskResult = await pool.query(
      `SELECT id, board_id FROM tasks WHERE id = $1 AND deleted_at IS NULL`,
      [taskId]
    );

    if (taskResult.rows.length === 0) {
      res.status(404).json({ error: 'Task not found' });
      return;
    }

    const task = taskResult.rows[0];

    // Verify board access
    const boardUrl = process.env.BOARD_SERVICE_URL || 'http://board:3003';
    const boardResponse = await fetch(`${boardUrl}/boards/${task.board_id}`, {
      headers: { 'Authorization': req.headers.authorization || '' },
    });

    if (!boardResponse.ok) {
      res.status(404).json({ error: 'Task not found' });
      return;
    }

    await pool.query(
      'UPDATE tasks SET deleted_at = NOW(), updated_at = NOW() WHERE id = $1',
      [taskId]
    );

    res.json({ message: 'Task deleted' });
  } catch (error) {
    console.error('Delete task error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;

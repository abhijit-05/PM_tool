/**
 * Label routes.
 * Workspace-scoped: POST /workspaces/:wsId/labels
 * Task-label: POST /tasks/:taskId/labels/:labelId, DELETE /tasks/:taskId/labels/:labelId
 */

import { Router, type Response } from 'express';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.js';
import { getPool } from '../db.js';

const router = Router();

// Helper: verify workspace membership
async function verifyWorkspaceMembership(workspaceId: string, userId: string, authHeader: string): Promise<boolean> {
  const workspacesUrl = process.env.WORKSPACE_SERVICE_URL || 'http://workspace:3002';
  try {
    const response = await fetch(`${workspacesUrl}/workspaces/${workspaceId}/members/${userId}`, {
      headers: { 'Authorization': authHeader },
    });
    return response.ok;
  } catch {
    return false;
  }
}

// POST /workspaces/:wsId/labels - Create label
router.post('/workspaces/:wsId/labels', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = req.user!.sub;
    const workspaceId = String(req.params.wsId);
    const { name, color } = req.body;
    const authHeader = req.headers.authorization || '';

    if (!name || typeof name !== 'string' || name.trim().length === 0) {
      res.status(400).json({ error: 'Label name is required' });
      return;
    }

    const isMember = await verifyWorkspaceMembership(workspaceId, userId, authHeader);
    if (!isMember) {
      res.status(403).json({ error: 'Not a member of this workspace' });
      return;
    }

    const pool = getPool();

    const result = await pool.query(
      `INSERT INTO labels (workspace_id, name, color)
       VALUES ($1, $2, $3)
       ON CONFLICT (workspace_id, name) DO UPDATE SET color = $3
       RETURNING id, name, color`,
      [workspaceId, name.trim(), color || '#6B7280']
    );

    const label = result.rows[0];
    res.status(201).json({
      id: label.id,
      name: label.name,
      color: label.color,
    });
  } catch (error) {
    console.error('Create label error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /tasks/:taskId/labels/:labelId - Apply label to task
router.post('/tasks/:taskId/labels/:labelId', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const taskId = String(req.params.taskId);
    const labelId = String(req.params.labelId);
    const authHeader = req.headers.authorization || '';

    // Verify task access
    const pool = getPool();
    const taskResult = await pool.query(
      `SELECT id, board_id FROM tasks WHERE id = $1 AND deleted_at IS NULL`,
      [taskId]
    );

    if (taskResult.rows.length === 0) {
      res.status(404).json({ error: 'Task not found' });
      return;
    }

    const boardUrl = process.env.BOARD_SERVICE_URL || 'http://board:3003';
    const boardResponse = await fetch(`${boardUrl}/boards/${taskResult.rows[0].board_id}`, {
      headers: { 'Authorization': authHeader },
    });

    if (!boardResponse.ok) {
      res.status(404).json({ error: 'Task not found' });
      return;
    }

    // Check if label exists
    const labelResult = await pool.query(
      `SELECT id FROM labels WHERE id = $1`,
      [labelId]
    );

    if (labelResult.rows.length === 0) {
      res.status(404).json({ error: 'Label not found' });
      return;
    }

    // Check if already applied
    const existingResult = await pool.query(
      `SELECT id FROM task_labels WHERE task_id = $1 AND label_id = $2`,
      [taskId, labelId]
    );

    if (existingResult.rows.length > 0) {
      res.status(409).json({ error: 'Label already applied' });
      return;
    }

    await pool.query(
      `INSERT INTO task_labels (task_id, label_id) VALUES ($1, $2)`,
      [taskId, labelId]
    );

    res.status(201).json({ message: 'Label applied' });
  } catch (error) {
    console.error('Apply label error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// DELETE /tasks/:taskId/labels/:labelId - Remove label from task
router.delete('/tasks/:taskId/labels/:labelId', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const taskId = String(req.params.taskId);
    const labelId = String(req.params.labelId);
    const authHeader = req.headers.authorization || '';

    // Verify task access
    const pool = getPool();
    const taskResult = await pool.query(
      `SELECT id, board_id FROM tasks WHERE id = $1 AND deleted_at IS NULL`,
      [taskId]
    );

    if (taskResult.rows.length === 0) {
      res.status(404).json({ error: 'Task not found' });
      return;
    }

    const boardUrl = process.env.BOARD_SERVICE_URL || 'http://board:3003';
    const boardResponse = await fetch(`${boardUrl}/boards/${taskResult.rows[0].board_id}`, {
      headers: { 'Authorization': authHeader },
    });

    if (!boardResponse.ok) {
      res.status(404).json({ error: 'Task not found' });
      return;
    }

    const result = await pool.query(
      `DELETE FROM task_labels WHERE task_id = $1 AND label_id = $2`,
      [taskId, labelId]
    );

    if (result.rowCount === 0) {
      res.status(404).json({ error: 'Label association not found' });
      return;
    }

    res.json({ message: 'Label removed' });
  } catch (error) {
    console.error('Remove label error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;

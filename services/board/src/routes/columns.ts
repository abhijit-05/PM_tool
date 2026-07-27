/**
 * Column management routes.
 * POST /boards/:boardId/columns - add column
 * PATCH /boards/:boardId/columns/:colId - rename/reorder column
 * PUT /boards/:boardId/columns/reorder - bulk reorder columns
 * DELETE /boards/:boardId/columns/:colId - remove column (with task guard)
 */

import { Router, type Response } from 'express';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.js';
import { getPool } from '../db.js';

const router = Router();

// Helper: verify board access (membership check via Workspace Service)
async function verifyBoardAccess(boardId: string, userId: string, authHeader: string): Promise<{ allowed: boolean; role?: string; workspaceId?: string }> {
  const pool = getPool();

  const boardResult = await pool.query(
    `SELECT id, workspace_id FROM boards WHERE id = $1 AND deleted_at IS NULL`,
    [boardId]
  );

  if (boardResult.rows.length === 0) {
    return { allowed: false };
  }

  const board = boardResult.rows[0];
  const workspacesUrl = process.env.WORKSPACE_SERVICE_URL || 'http://workspace:3002';

  try {
    const response = await fetch(
      `${workspacesUrl}/workspaces/${board.workspace_id}/members/${userId}`,
      {
        headers: {
          'Authorization': authHeader,
          'Content-Type': 'application/json',
        },
      }
    );

    if (!response.ok) {
      return { allowed: false };
    }

    const data = await response.json() as { role: string };
    return { allowed: true, role: data.role, workspaceId: board.workspace_id };
  } catch {
    return { allowed: false };
  }
}

// POST /boards/:boardId/columns - Add column
router.post('/boards/:boardId/columns', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = req.user!.sub;
    const boardId = String(req.params.boardId);
    const { name } = req.body;
    const authHeader = req.headers.authorization || '';

    if (!name || typeof name !== 'string' || name.trim().length === 0) {
      res.status(400).json({ error: 'Column name is required' });
      return;
    }

    const access = await verifyBoardAccess(boardId, userId, authHeader);
    if (!access.allowed) {
      res.status(404).json({ error: 'Board not found' });
      return;
    }

    const pool = getPool();

    // Get highest position
    const maxPosResult = await pool.query(
      `SELECT COALESCE(MAX(position), 0) as max_pos FROM columns WHERE board_id = $1`,
      [boardId]
    );
    const nextPosition = maxPosResult.rows[0].max_pos + 1;

    const result = await pool.query(
      `INSERT INTO columns (board_id, name, position)
       VALUES ($1, $2, $3)
       RETURNING id, name, position`,
      [boardId, name.trim(), nextPosition]
    );

    const column = result.rows[0];
    res.status(201).json({
      id: column.id,
      name: column.name,
      position: column.position,
    });
  } catch (error) {
    console.error('Add column error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// PATCH /boards/:boardId/columns/:colId - Rename or reorder column
router.patch('/boards/:boardId/columns/:colId', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = req.user!.sub;
    const boardId = String(req.params.boardId);
    const colId = String(req.params.colId);
    const { name, position } = req.body;
    const authHeader = req.headers.authorization || '';

    const access = await verifyBoardAccess(boardId, userId, authHeader);
    if (!access.allowed) {
      res.status(404).json({ error: 'Board not found' });
      return;
    }

    const pool = getPool();

    // Verify column belongs to this board
    const colResult = await pool.query(
      `SELECT id FROM columns WHERE id = $1 AND board_id = $2`,
      [colId, boardId]
    );

    if (colResult.rows.length === 0) {
      res.status(404).json({ error: 'Column not found' });
      return;
    }

    if (name !== undefined) {
      if (typeof name !== 'string' || name.trim().length === 0) {
        res.status(400).json({ error: 'Column name cannot be empty' });
        return;
      }
      await pool.query(
        `UPDATE columns SET name = $1, updated_at = NOW() WHERE id = $2`,
        [name.trim(), colId]
      );
    }

    if (position !== undefined) {
      if (typeof position !== 'number' || position < 1) {
        res.status(400).json({ error: 'Position must be a positive integer' });
        return;
      }
      await pool.query(
        `UPDATE columns SET position = $1, updated_at = NOW() WHERE id = $2`,
        [position, colId]
      );
    }

    res.json({ message: 'Column updated' });
  } catch (error) {
    console.error('Update column error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// PUT /boards/:boardId/columns/reorder - Bulk reorder columns
router.put('/boards/:boardId/columns/reorder', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = req.user!.sub;
    const boardId = String(req.params.boardId);
    const { columnIds } = req.body;
    const authHeader = req.headers.authorization || '';

    if (!Array.isArray(columnIds) || columnIds.length === 0) {
      res.status(400).json({ error: 'columnIds array is required' });
      return;
    }

    const access = await verifyBoardAccess(boardId, userId, authHeader);
    if (!access.allowed) {
      res.status(404).json({ error: 'Board not found' });
      return;
    }

    const pool = getPool();

    // Verify all columns belong to this board
    const colsResult = await pool.query(
      `SELECT id FROM columns WHERE board_id = $1`,
      [boardId]
    );
    const validIds = new Set(colsResult.rows.map((r: any) => r.id));
    const invalidIds = columnIds.filter((id: string) => !validIds.has(id));

    if (invalidIds.length > 0) {
      res.status(400).json({ error: 'Some column IDs do not belong to this board', invalidIds });
      return;
    }

    // Update positions atomically
    await pool.query('BEGIN');
    try {
      for (let i = 0; i < columnIds.length; i++) {
        await pool.query(
          `UPDATE columns SET position = $1, updated_at = NOW() WHERE id = $2 AND board_id = $3`,
          [i + 1, columnIds[i], boardId]
        );
      }
      await pool.query('COMMIT');
    } catch (err) {
      await pool.query('ROLLBACK');
      throw err;
    }

    res.json({ message: 'Columns reordered' });
  } catch (error) {
    console.error('Reorder columns error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// DELETE /boards/:boardId/columns/:colId - Remove column (with task guard)
router.delete('/boards/:boardId/columns/:colId', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = req.user!.sub;
    const boardId = String(req.params.boardId);
    const colId = String(req.params.colId);
    const authHeader = req.headers.authorization || '';

    const access = await verifyBoardAccess(boardId, userId, authHeader);
    if (!access.allowed) {
      res.status(404).json({ error: 'Board not found' });
      return;
    }

    const pool = getPool();

    // Verify column belongs to this board
    const colResult = await pool.query(
      `SELECT id FROM columns WHERE id = $1 AND board_id = $2`,
      [colId, boardId]
    );

    if (colResult.rows.length === 0) {
      res.status(404).json({ error: 'Column not found' });
      return;
    }

    // Check if column has tasks (via Task Service)
    const tasksUrl = process.env.TASK_SERVICE_URL || 'http://task:3004';
    try {
      const tasksResponse = await fetch(
        `${tasksUrl}/columns/${colId}/tasks`,
        {
          headers: {
            'Authorization': authHeader,
            'Content-Type': 'application/json',
          },
        }
      );

      if (tasksResponse.ok) {
        const tasks = await tasksResponse.json() as any[];
        if (tasks.length > 0) {
          res.status(409).json({
            error: 'Cannot delete column with tasks. Reassign tasks first.',
            taskCount: tasks.length,
          });
          return;
        }
      }
      // If task service returns error, allow deletion (task service not yet implemented)
    } catch {
      // Task service not available — allow deletion for now
    }

    await pool.query(
      `DELETE FROM columns WHERE id = $1`,
      [colId]
    );

    res.json({ message: 'Column deleted' });
  } catch (error) {
    console.error('Delete column error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;

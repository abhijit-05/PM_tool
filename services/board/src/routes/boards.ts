/**
 * Board CRUD routes.
 * Workspace-scoped: POST /workspaces/:wsId/boards, GET /workspaces/:wsId/boards
 * Board-scoped: GET /boards/:id, PATCH /boards/:id, DELETE /boards/:id
 */

import { Router, type Response } from 'express';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.js';
import { appendToOutbox } from '@taskflow/shared';
import { requireMembership, requireRole, type MembershipRequest } from '../middleware/membership.js';
import { getPool } from '../db.js';

const router = Router();

// POST /workspaces/:wsId/boards - Create board with default columns
router.post('/workspaces/:wsId/boards', requireAuth, requireMembership, async (req: MembershipRequest, res: Response) => {
  try {
    const userId = req.user!.sub;
    const workspaceId = String(req.params.wsId);
    const { name, description } = req.body;

    if (!name || typeof name !== 'string' || name.trim().length === 0) {
      res.status(400).json({ error: 'Board name is required' });
      return;
    }

    const pool = getPool();

    await pool.query('BEGIN');
    try {
      // Create board
      const boardResult = await pool.query(
        `INSERT INTO boards (workspace_id, name, description, created_by)
         VALUES ($1, $2, $3, $4)
         RETURNING id, name, description, created_by, created_at`,
        [workspaceId, name.trim(), description || null, userId]
      );
      const board = boardResult.rows[0];

      // Create default columns
      const defaultColumns = ['Backlog', 'In Progress', 'Done'];
      for (let i = 0; i < defaultColumns.length; i++) {
        await pool.query(
          `INSERT INTO columns (board_id, name, position)
           VALUES ($1, $2, $3)`,
          [board.id, defaultColumns[i], i + 1]
        );
      }

      await pool.query('COMMIT');

      // Fetch the created columns
      const columnsResult = await pool.query(
        `SELECT id, name, position FROM columns WHERE board_id = $1 ORDER BY position`,
        [board.id]
      );

      res.status(201).json({
        id: board.id,
        name: board.name,
        description: board.description,
        createdBy: board.created_by,
        createdAt: board.created_at,
        columns: columnsResult.rows,
      });
    } catch (err) {
      await pool.query('ROLLBACK');
      throw err;
    }
  } catch (error) {
    console.error('Create board error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /workspaces/:wsId/boards - List boards in workspace (exclude archived)
router.get('/workspaces/:wsId/boards', requireAuth, requireMembership, async (req: MembershipRequest, res: Response) => {
  try {
    const workspaceId = String(req.params.wsId);
    const pool = getPool();

    const result = await pool.query(
      `SELECT id, name, description, created_by, archived_at, created_at
       FROM boards
       WHERE workspace_id = $1 AND archived_at IS NULL AND deleted_at IS NULL
       ORDER BY created_at DESC`,
      [workspaceId]
    );

    res.json(result.rows.map(r => ({
      id: r.id,
      name: r.name,
      description: r.description,
      createdBy: r.created_by,
      createdAt: r.created_at,
    })));
  } catch (error) {
    console.error('List boards error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /boards/:id - Get board by ID with columns
router.get('/boards/:id', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = req.user!.sub;
    const boardId = String(req.params.id);
    const pool = getPool();

    // Get board and verify workspace membership
    const boardResult = await pool.query(
      `SELECT id, workspace_id, name, description, created_by, archived_at, created_at
       FROM boards
       WHERE id = $1 AND deleted_at IS NULL`,
      [boardId]
    );

    if (boardResult.rows.length === 0) {
      res.status(404).json({ error: 'Board not found' });
      return;
    }

    const board = boardResult.rows[0];

    // Verify membership via Workspace Service
    const workspacesUrl = process.env.WORKSPACE_SERVICE_URL || 'http://workspace:3002';
    const membershipResponse = await fetch(
      `${workspacesUrl}/workspaces/${board.workspace_id}/members/${userId}`,
      {
        headers: {
          'Authorization': req.headers.authorization || '',
          'Content-Type': 'application/json',
        },
      }
    );

    if (!membershipResponse.ok) {
      res.status(404).json({ error: 'Board not found' });
      return;
    }

    // Fetch columns
    const columnsResult = await pool.query(
      `SELECT id, name, position FROM columns WHERE board_id = $1 ORDER BY position`,
      [boardId]
    );

    res.json({
      id: board.id,
      workspaceId: board.workspace_id,
      name: board.name,
      description: board.description,
      createdBy: board.created_by,
      archivedAt: board.archived_at,
      createdAt: board.created_at,
      columns: columnsResult.rows,
    });
  } catch (error) {
    console.error('Get board error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// PATCH /boards/:id - Update board (name)
router.patch('/boards/:id', requireAuth, async (req: MembershipRequest, res: Response) => {
  try {
    const userId = req.user!.sub;
    const boardId = String(req.params.id);
    const { name } = req.body;
    const pool = getPool();

    // Get board
    const boardResult = await pool.query(
      `SELECT id, workspace_id FROM boards WHERE id = $1 AND deleted_at IS NULL`,
      [boardId]
    );

    if (boardResult.rows.length === 0) {
      res.status(404).json({ error: 'Board not found' });
      return;
    }

    const board = boardResult.rows[0];

    // Verify membership with admin/owner role
    const workspacesUrl = process.env.WORKSPACE_SERVICE_URL || 'http://workspace:3002';
    const membershipResponse = await fetch(
      `${workspacesUrl}/workspaces/${board.workspace_id}/members/${userId}`,
      {
        headers: {
          'Authorization': req.headers.authorization || '',
          'Content-Type': 'application/json',
        },
      }
    );

    if (!membershipResponse.ok) {
      res.status(404).json({ error: 'Board not found' });
      return;
    }

    const membershipData = await membershipResponse.json() as { role: string };
    if (!['owner', 'admin'].includes(membershipData.role)) {
      res.status(403).json({ error: 'Only Owner or Admin can update board' });
      return;
    }

    if (!name || typeof name !== 'string' || name.trim().length === 0) {
      res.status(400).json({ error: 'Board name is required' });
      return;
    }

    await pool.query(
      'UPDATE boards SET name = $1, updated_at = NOW() WHERE id = $2',
      [name.trim(), boardId]
    );

    res.json({ message: 'Board updated' });
  } catch (error) {
    console.error('Update board error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /boards/:id/archive - Archive board
router.post('/boards/:id/archive', requireAuth, async (req: MembershipRequest, res: Response) => {
  try {
    const userId = req.user!.sub;
    const boardId = String(req.params.id);
    const pool = getPool();

    // Get board
    const boardResult = await pool.query(
      `SELECT id, workspace_id FROM boards WHERE id = $1 AND deleted_at IS NULL`,
      [boardId]
    );

    if (boardResult.rows.length === 0) {
      res.status(404).json({ error: 'Board not found' });
      return;
    }

    const board = boardResult.rows[0];

    // Verify membership with admin/owner role
    const workspacesUrl = process.env.WORKSPACE_SERVICE_URL || 'http://workspace:3002';
    const membershipResponse = await fetch(
      `${workspacesUrl}/workspaces/${board.workspace_id}/members/${userId}`,
      {
        headers: {
          'Authorization': req.headers.authorization || '',
          'Content-Type': 'application/json',
        },
      }
    );

    if (!membershipResponse.ok) {
      res.status(404).json({ error: 'Board not found' });
      return;
    }

    const membershipData = await membershipResponse.json() as { role: string };
    if (!['owner', 'admin'].includes(membershipData.role)) {
      res.status(403).json({ error: 'Only Owner or Admin can archive board' });
      return;
    }

    await pool.query(
      'UPDATE boards SET archived_at = NOW(), updated_at = NOW() WHERE id = $1',
      [boardId]
    );

    res.json({ message: 'Board archived' });
  } catch (error) {
    console.error('Archive board error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// DELETE /boards/:id - Soft-delete board
router.delete('/boards/:id', requireAuth, async (req: MembershipRequest, res: Response) => {
  try {
    const userId = req.user!.sub;
    const boardId = String(req.params.id);
    const pool = getPool();

    // Get board
    const boardResult = await pool.query(
      `SELECT id, workspace_id FROM boards WHERE id = $1 AND deleted_at IS NULL`,
      [boardId]
    );

    if (boardResult.rows.length === 0) {
      res.status(404).json({ error: 'Board not found' });
      return;
    }

    const board = boardResult.rows[0];

    // Verify membership with owner role
    const workspacesUrl = process.env.WORKSPACE_SERVICE_URL || 'http://workspace:3002';
    const membershipResponse = await fetch(
      `${workspacesUrl}/workspaces/${board.workspace_id}/members/${userId}`,
      {
        headers: {
          'Authorization': req.headers.authorization || '',
          'Content-Type': 'application/json',
        },
      }
    );

    if (!membershipResponse.ok) {
      res.status(404).json({ error: 'Board not found' });
      return;
    }

    const membershipData = await membershipResponse.json() as { role: string };
    if (membershipData.role !== 'owner') {
      res.status(403).json({ error: 'Only Owner can delete board' });
      return;
    }

    await pool.query(
      'UPDATE boards SET deleted_at = NOW(), updated_at = NOW() WHERE id = $1',
      [boardId]
    );

    // Publish board.deleted event
    console.log(JSON.stringify({
      event: 'board.deleted',
      payload: { boardId, workspaceId: board.workspace_id },
      timestamp: new Date().toISOString(),
    }));

    // Append to outbox for async consumers (ADR-004)
    await appendToOutbox(pool, {
      eventType: 'board.deleted',
      payload: { boardId, workspaceId: board.workspace_id },
    });

    res.json({ message: 'Board deleted' });
  } catch (error) {
    console.error('Delete board error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;

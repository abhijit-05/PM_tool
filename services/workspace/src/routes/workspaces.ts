/**
 * Workspace CRUD routes.
 * POST / - create, GET / - list mine, GET /:id, PATCH /:id, DELETE /:id
 */

import { Router, type Response } from 'express';
import { createAuthMiddleware, type AuthenticatedRequest, generateRefreshToken, hashToken } from '@taskflow/shared';
import { getPool } from '../db.js';

const router = Router();

let authMiddleware: ReturnType<typeof createAuthMiddleware> | null = null;

function getAuthMiddleware() {
  if (!authMiddleware) {
    const publicKey = process.env.JWT_PUBLIC_KEY;
    if (!publicKey) throw new Error('JWT public key not configured');
    authMiddleware = createAuthMiddleware(publicKey);
  }
  return authMiddleware;
}

function requireAuth(req: any, res: any, next: any) {
  getAuthMiddleware()(req as AuthenticatedRequest, res, next);
}

// Helper: check if user is member of workspace with given roles
async function checkMembership(pool: any, workspaceId: string, userId: string, allowedRoles?: string[]) {
  const result = await pool.query(
    'SELECT role FROM memberships WHERE workspace_id = $1 AND user_id = $2',
    [workspaceId, userId]
  );
  if (result.rows.length === 0) return null;
  const role = result.rows[0].role;
  if (allowedRoles && !allowedRoles.includes(role)) return null;
  return role;
}

// POST / - Create workspace (user becomes Owner)
router.post('/', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = req.user!.sub;
    const { name } = req.body;

    if (!name || typeof name !== 'string' || name.trim().length === 0) {
      res.status(400).json({ error: 'Workspace name is required' });
      return;
    }

    const pool = getPool();

    await pool.query('BEGIN');
    try {
      const wsResult = await pool.query(
        `INSERT INTO workspaces (name, owner_user_id) VALUES ($1, $2) RETURNING id, name, created_at`,
        [name.trim(), userId]
      );
      const workspace = wsResult.rows[0];

      await pool.query(
        `INSERT INTO memberships (workspace_id, user_id, role) VALUES ($1, $2, 'owner')`,
        [workspace.id, userId]
      );

      await pool.query('COMMIT');

      // Log event
      console.log(JSON.stringify({
        event: 'workspace.member_added',
        payload: { workspaceId: workspace.id, userId, role: 'owner' },
        timestamp: new Date().toISOString(),
      }));

      res.status(201).json({
        id: workspace.id,
        name: workspace.name,
        createdAt: workspace.created_at,
      });
    } catch (err) {
      await pool.query('ROLLBACK');
      throw err;
    }
  } catch (error) {
    console.error('Create workspace error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// GET / - List my workspaces
router.get('/', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = req.user!.sub;
    const pool = getPool();

    const result = await pool.query(
      `SELECT w.id, w.name, w.created_at, m.role
       FROM workspaces w
       JOIN memberships m ON w.id = m.workspace_id
       WHERE m.user_id = $1 AND w.deleted_at IS NULL
       ORDER BY w.created_at DESC`,
      [userId]
    );

    res.json(result.rows.map(r => ({
      id: r.id,
      name: r.name,
      role: r.role,
      createdAt: r.created_at,
    })));
  } catch (error) {
    console.error('List workspaces error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /:id - Get workspace by ID
router.get('/:id', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = req.user!.sub;
    const { id } = req.params;
    const pool = getPool();

    const role = await checkMembership(pool, String(id), userId);
    if (!role) {
      res.status(404).json({ error: 'Workspace not found' });
      return;
    }

    const result = await pool.query(
      'SELECT id, name, created_at, updated_at FROM workspaces WHERE id = $1 AND deleted_at IS NULL',
      [id]
    );

    if (result.rows.length === 0) {
      res.status(404).json({ error: 'Workspace not found' });
      return;
    }

    const ws = result.rows[0];
    const members = await pool.query(
      `SELECT m.user_id, m.role, m.created_at
       FROM memberships m WHERE m.workspace_id = $1 ORDER BY m.created_at`,
      [id]
    );

    res.json({
      ...ws,
      myRole: role,
      members: members.rows,
    });
  } catch (error) {
    console.error('Get workspace error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// PATCH /:id - Update workspace
router.patch('/:id', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = req.user!.sub;
    const { id } = req.params;
    const { name } = req.body;
    const pool = getPool();

    const role = await checkMembership(pool, String(id), userId, ['owner', 'admin']);
    if (!role) {
      res.status(403).json({ error: 'Only Owner or Admin can update workspace' });
      return;
    }

    if (!name || typeof name !== 'string' || name.trim().length === 0) {
      res.status(400).json({ error: 'Workspace name is required' });
      return;
    }

    await pool.query(
      'UPDATE workspaces SET name = $1, updated_at = NOW() WHERE id = $2 AND deleted_at IS NULL',
      [name.trim(), id]
    );

    res.json({ message: 'Workspace updated' });
  } catch (error) {
    console.error('Update workspace error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// DELETE /:id - Soft-delete workspace
router.delete('/:id', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = req.user!.sub;
    const { id } = req.params;
    const pool = getPool();

    const role = await checkMembership(pool, String(id), userId, ['owner']);
    if (!role) {
      res.status(403).json({ error: 'Only Owner can delete workspace' });
      return;
    }

    await pool.query(
      'UPDATE workspaces SET deleted_at = NOW(), updated_at = NOW() WHERE id = $1',
      [id]
    );

    console.log(JSON.stringify({
      event: 'workspace.deleted',
      payload: { workspaceId: id },
      timestamp: new Date().toISOString(),
    }));

    res.json({ message: 'Workspace deleted' });
  } catch (error) {
    console.error('Delete workspace error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;
export { checkMembership };

/**
 * Member management routes.
 * PATCH /:wsId/members/:userId - change role
 * DELETE /:wsId/members/:userId - remove member
 */

import { Router, type Response } from 'express';
import { createAuthMiddleware, type AuthenticatedRequest } from '@taskflow/shared';
import { getPool } from '../db.js';
import { checkMembership } from './workspaces.js';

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

// Helper: check if user is the last owner
async function isLastOwner(pool: any, workspaceId: string, userId: string): Promise<boolean> {
  const result = await pool.query(
    `SELECT COUNT(*) as count FROM memberships
     WHERE workspace_id = $1 AND role = 'owner' AND user_id != $2`,
    [workspaceId, userId]
  );
  return parseInt(result.rows[0].count) === 0;
}

// PATCH /:wsId/members/:userId - Change member role
router.patch('/:wsId/members/:userId', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const actorId = req.user!.sub;
    const { wsId, userId } = req.params;
    const { role } = req.body;
    const pool = getPool();

    if (!role || !['owner', 'admin', 'member'].includes(role)) {
      res.status(400).json({ error: 'Valid role required (owner, admin, member)' });
      return;
    }

    // Check actor is Owner or Admin
    const actorRole = await checkMembership(pool, String(wsId), actorId, ['owner', 'admin']);
    if (!actorRole) {
      res.status(403).json({ error: 'Only Owner or Admin can change roles' });
      return;
    }

    // Non-Owners cannot assign Owner role
    if (role === 'owner' && actorRole !== 'owner') {
      res.status(403).json({ error: 'Only Owner can assign Owner role' });
      return;
    }

    // Check target is a member
    const targetRole = await checkMembership(pool, String(wsId), String(userId));
    if (!targetRole) {
      res.status(404).json({ error: 'User is not a member of this workspace' });
      return;
    }

    // Protect last Owner
    if (targetRole === 'owner' && role !== 'owner') {
      const lastOwner = await isLastOwner(pool, String(wsId), String(userId));
      if (lastOwner) {
        res.status(400).json({ error: 'Cannot demote the last Owner' });
        return;
      }
    }

    await pool.query(
      'UPDATE memberships SET role = $1 WHERE workspace_id = $2 AND user_id = $3',
      [role, wsId, userId]
    );

    res.json({ message: 'Role updated' });
  } catch (error) {
    console.error('Change role error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// DELETE /:wsId/members/:userId - Remove member
router.delete('/:wsId/members/:userId', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const actorId = req.user!.sub;
    const { wsId, userId } = req.params;
    const pool = getPool();

    // Check actor is Owner or Admin
    const actorRole = await checkMembership(pool, String(wsId), actorId, ['owner', 'admin']);
    if (!actorRole) {
      res.status(403).json({ error: 'Only Owner or Admin can remove members' });
      return;
    }

    // Check target is a member
    const targetRole = await checkMembership(pool, String(wsId), String(userId));
    if (!targetRole) {
      res.status(404).json({ error: 'User is not a member of this workspace' });
      return;
    }

    // Protect last Owner
    if (targetRole === 'owner') {
      const lastOwner = await isLastOwner(pool, String(wsId), String(userId));
      if (lastOwner) {
        res.status(400).json({ error: 'Cannot remove the last Owner' });
        return;
      }
    }

    await pool.query(
      'DELETE FROM memberships WHERE workspace_id = $1 AND user_id = $2',
      [wsId, userId]
    );

    console.log(JSON.stringify({
      event: 'workspace.member_removed',
      payload: { workspaceId: wsId, userId },
      timestamp: new Date().toISOString(),
    }));

    res.json({ message: 'Member removed' });
  } catch (error) {
    console.error('Remove member error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;

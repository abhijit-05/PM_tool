/**
 * Invitation routes.
 * POST /:wsId/invitations - invite member
 * POST /invitations/:token/accept - accept invitation
 * POST /invitations/:token/decline - decline invitation
 */

import { Router, type Response } from 'express';
import { createAuthMiddleware, type AuthenticatedRequest, generateRefreshToken, hashToken, appendToOutbox } from '@taskflow/shared';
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

// POST /:wsId/invitations - Invite member
router.post('/:wsId/invitations', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const actorId = req.user!.sub;
    const { wsId } = req.params;
    const { email, role } = req.body;
    const pool = getPool();

    if (!email || typeof email !== 'string') {
      res.status(400).json({ error: 'Email is required' });
      return;
    }

    const inviteRole = role || 'member';
    if (!['admin', 'member'].includes(inviteRole)) {
      res.status(400).json({ error: 'Valid role required (admin, member)' });
      return;
    }

    // Check actor is Owner or Admin
    const actorRole = await checkMembership(pool, String(wsId), actorId, ['owner', 'admin']);
    if (!actorRole) {
      res.status(403).json({ error: 'Only Owner or Admin can invite members' });
      return;
    }

    // Check if already a member
    const existingMember = await pool.query(
      'SELECT id FROM memberships WHERE workspace_id = $1 AND user_id IN (SELECT id FROM identity.users WHERE email = $2)',
      [wsId, email.toLowerCase()]
    );
    if (existingMember.rows.length > 0) {
      res.status(409).json({ error: 'User is already a member' });
      return;
    }

    // Check for existing pending invitation
    const existingInvite = await pool.query(
      `SELECT id FROM invitations WHERE workspace_id = $1 AND email = $2 AND status = 'pending'`,
      [wsId, email.toLowerCase()]
    );
    if (existingInvite.rows.length > 0) {
      res.status(409).json({ error: 'Invitation already pending' });
      return;
    }

    // Create invitation
    const inviteToken = generateRefreshToken();
    const tokenHash = hashToken(inviteToken);
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000); // 7 days

    const result = await pool.query(
      `INSERT INTO invitations (workspace_id, email, invited_by, role, token, expires_at)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING id, email, role, expires_at`,
      [wsId, email.toLowerCase(), actorId, inviteRole, tokenHash, expiresAt]
    );

    console.log(JSON.stringify({
      event: 'workspace.invite_sent',
      payload: { workspaceId: wsId, email: email.toLowerCase(), role: inviteRole, invitationId: result.rows[0].id },
      timestamp: new Date().toISOString(),
    }));

    // Append to outbox for async consumers (ADR-004)
    await appendToOutbox(pool, {
      eventType: 'workspace.invite_sent',
      payload: {
        workspaceId: wsId,
        email: email.toLowerCase(),
        role: inviteRole,
        invitationId: result.rows[0].id,
        invitedBy: actorId,
      },
    });

    // In dev mode, log the token
    if (process.env.NODE_ENV !== 'production') {
      console.log(`[DEV] Invitation token for ${email}: ${inviteToken}`);
    }

    res.status(201).json({
      id: result.rows[0].id,
      email: result.rows[0].email,
      role: result.rows[0].role,
      expiresAt: result.rows[0].expires_at,
    });
  } catch (error) {
    console.error('Invite error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /invitations/:token/accept - Accept invitation
router.post('/invitations/:token/accept', async (req: any, res: Response) => {
  try {
    const { token } = req.params;
    const pool = getPool();
    const tokenHash = hashToken(token);

    // Find invitation
    const inviteResult = await pool.query(
      `SELECT id, workspace_id, email, role, expires_at, status
       FROM invitations WHERE token = $1`,
      [tokenHash]
    );

    if (inviteResult.rows.length === 0) {
      res.status(400).json({ error: 'Invalid invitation token' });
      return;
    }

    const invitation = inviteResult.rows[0];

    if (invitation.status !== 'pending') {
      res.status(400).json({ error: `Invitation already ${invitation.status}` });
      return;
    }

    if (new Date(invitation.expires_at) < new Date()) {
      res.status(400).json({ error: 'Invitation has expired' });
      return;
    }

    // Find user by email
    const userResult = await pool.query(
      'SELECT id FROM identity.users WHERE email = $1',
      [invitation.email]
    );

    if (userResult.rows.length === 0) {
      res.status(400).json({ error: 'Please register first before accepting this invitation' });
      return;
    }

    const userId = userResult.rows[0].id;

    await pool.query('BEGIN');
    try {
      // Create membership
      await pool.query(
        `INSERT INTO memberships (workspace_id, user_id, role) VALUES ($1, $2, $3)
         ON CONFLICT (workspace_id, user_id) DO UPDATE SET role = $3`,
        [invitation.workspace_id, userId, invitation.role]
      );

      // Mark invitation as accepted
      await pool.query(
        `UPDATE invitations SET status = 'accepted' WHERE id = $1`,
        [invitation.id]
      );

      await pool.query('COMMIT');

      console.log(JSON.stringify({
        event: 'workspace.member_added',
        payload: { workspaceId: invitation.workspace_id, userId, role: invitation.role },
        timestamp: new Date().toISOString(),
      }));

      res.json({ message: 'Invitation accepted' });
    } catch (err) {
      await pool.query('ROLLBACK');
      throw err;
    }
  } catch (error) {
    console.error('Accept invitation error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /invitations/:token/decline - Decline invitation
router.post('/invitations/:token/decline', async (req: any, res: Response) => {
  try {
    const { token } = req.params;
    const pool = getPool();
    const tokenHash = hashToken(token);

    const result = await pool.query(
      `UPDATE invitations SET status = 'declined' WHERE token = $1 AND status = 'pending' RETURNING id`,
      [tokenHash]
    );

    if (result.rows.length === 0) {
      res.status(400).json({ error: 'Invalid or already processed invitation' });
      return;
    }

    res.json({ message: 'Invitation declined' });
  } catch (error) {
    console.error('Decline invitation error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;

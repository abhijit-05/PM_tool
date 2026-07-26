/**
 * GET /me and PATCH /me - Profile management endpoints.
 */

import { Router, type Response } from 'express';
import { createAuthMiddleware, type AuthenticatedRequest, hashToken, generateRefreshToken } from '@taskflow/shared';
import { getPool } from '../db.js';

const router = Router();

// Create auth middleware instance (lazy init)
let authMiddleware: ReturnType<typeof createAuthMiddleware> | null = null;

function getAuthMiddleware() {
  if (!authMiddleware) {
    const publicKey = process.env.JWT_PUBLIC_KEY;
    if (!publicKey) {
      throw new Error('JWT public key not configured');
    }
    authMiddleware = createAuthMiddleware(publicKey);
  }
  return authMiddleware;
}

// GET /me - Get current user profile (protected)
router.get('/me', async (req, res, next) => {
  try {
    await getAuthMiddleware()(req as AuthenticatedRequest, res, next);
  } catch (err) {
    next(err);
  }
}, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = req.user?.sub;
    if (!userId) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }

    const pool = getPool();
    const result = await pool.query(
      `SELECT id, email, display_name, avatar_url, email_verified, created_at, updated_at
       FROM users
       WHERE id = $1`,
      [userId]
    );

    if (result.rows.length === 0) {
      res.status(404).json({ error: 'User not found' });
      return;
    }

    const user = result.rows[0];
    res.json({
      id: user.id,
      email: user.email,
      displayName: user.display_name,
      avatarUrl: user.avatar_url,
      emailVerified: user.email_verified,
      createdAt: user.created_at,
      updatedAt: user.updated_at,
    });
  } catch (error) {
    console.error('Get profile error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// PATCH /me - Update current user profile (protected)
router.patch('/me', async (req, res, next) => {
  try {
    await getAuthMiddleware()(req as AuthenticatedRequest, res, next);
  } catch (err) {
    next(err);
  }
}, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = req.user?.sub;
    if (!userId) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }

    const { displayName, avatarUrl, email } = req.body;
    const pool = getPool();

    // Get current user
    const currentUser = await pool.query(
      'SELECT id, email FROM users WHERE id = $1',
      [userId]
    );

    if (currentUser.rows.length === 0) {
      res.status(404).json({ error: 'User not found' });
      return;
    }

    const updates: string[] = [];
    const values: any[] = [];
    let paramIndex = 1;

    if (displayName !== undefined) {
      updates.push(`display_name = $${paramIndex++}`);
      values.push(displayName);
    }

    if (avatarUrl !== undefined) {
      updates.push(`avatar_url = $${paramIndex++}`);
      values.push(avatarUrl);
    }

    let emailChanged = false;
    if (email && email !== currentUser.rows[0].email) {
      // Check if new email is already taken
      const existingEmail = await pool.query(
        'SELECT id FROM users WHERE email = $1 AND id != $2',
        [email.toLowerCase(), userId]
      );

      if (existingEmail.rows.length > 0) {
        res.status(409).json({ error: 'Email already in use' });
        return;
      }

      updates.push(`email = $${paramIndex++}`);
      values.push(email.toLowerCase());

      // Mark as unverified when email changes
      updates.push(`email_verified = FALSE`);
      emailChanged = true;
    }

    if (updates.length === 0) {
      res.status(400).json({ error: 'No fields to update' });
      return;
    }

    updates.push(`updated_at = NOW()`);
    values.push(userId);

    await pool.query('BEGIN');
    try {
      await pool.query(
        `UPDATE users SET ${updates.join(', ')} WHERE id = $${paramIndex}`,
        values
      );

      // If email changed, generate new verification token
      if (emailChanged) {
        const verificationToken = generateRefreshToken();
        const tokenHash = hashToken(verificationToken);
        const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);

        await pool.query(
          `INSERT INTO email_verification_tokens (user_id, token_hash, expires_at)
           VALUES ($1, $2, $3)`,
          [userId, tokenHash, expiresAt]
        );

        if (process.env.NODE_ENV !== 'production') {
          console.log(`[DEV] New verification token for ${email}: ${verificationToken}`);
        }
      }

      await pool.query('COMMIT');
    } catch (err) {
      await pool.query('ROLLBACK');
      throw err;
    }

    // Return updated profile
    const updatedUser = await pool.query(
      `SELECT id, email, display_name, avatar_url, email_verified, created_at, updated_at
       FROM users
       WHERE id = $1`,
      [userId]
    );

    const user = updatedUser.rows[0];
    res.json({
      id: user.id,
      email: user.email,
      displayName: user.display_name,
      avatarUrl: user.avatar_url,
      emailVerified: user.email_verified,
      createdAt: user.created_at,
      updatedAt: user.updated_at,
    });
  } catch (error) {
    console.error('Update profile error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;

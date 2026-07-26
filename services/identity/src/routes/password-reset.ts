/**
 * POST /password-reset/request and POST /password-reset/confirm
 */

import { Router, type Request, type Response } from 'express';
import { generateRefreshToken, hashToken, hashPassword, validatePasswordComplexity } from '@taskflow/shared';
import { getPool } from '../db.js';

const router = Router();

// POST /password-reset/request
router.post('/request', async (req: Request, res: Response) => {
  try {
    const { email } = req.body;

    // Always return success to prevent email enumeration
    if (!email) {
      res.json({ message: 'If an account with that email exists, a reset link has been sent.' });
      return;
    }

    const pool = getPool();

    // Find user by email
    const userResult = await pool.query(
      'SELECT id FROM users WHERE email = $1',
      [email.toLowerCase()]
    );

    if (userResult.rows.length === 0) {
      // Return same response to prevent enumeration
      res.json({ message: 'If an account with that email exists, a reset link has been sent.' });
      return;
    }

    const user = userResult.rows[0];

    // Generate reset token
    const resetToken = generateRefreshToken();
    const tokenHash = hashToken(resetToken);
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000); // 1 hour

    await pool.query(
      `INSERT INTO password_reset_tokens (user_id, token_hash, expires_at)
       VALUES ($1, $2, $3)`,
      [user.id, tokenHash, expiresAt]
    );

    // In dev mode, log the token (in production, send email)
    if (process.env.NODE_ENV !== 'production') {
      console.log(`[DEV] Password reset token for ${email}: ${resetToken}`);
    }

    res.json({ message: 'If an account with that email exists, a reset link has been sent.' });
  } catch (error) {
    console.error('Password reset request error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /password-reset/confirm
router.post('/confirm', async (req: Request, res: Response) => {
  try {
    const { token, newPassword } = req.body;

    if (!token || !newPassword) {
      res.status(400).json({ error: 'Token and new password are required' });
      return;
    }

    // Validate password complexity
    const passwordError = validatePasswordComplexity(newPassword);
    if (passwordError) {
      res.status(400).json({ error: passwordError });
      return;
    }

    const pool = getPool();
    const tokenHash = hashToken(token);

    // Find the reset token
    const tokenResult = await pool.query(
      `SELECT id, user_id, expires_at, used_at
       FROM password_reset_tokens
       WHERE token_hash = $1`,
      [tokenHash]
    );

    if (tokenResult.rows.length === 0) {
      res.status(400).json({ error: 'Invalid or expired reset token' });
      return;
    }

    const resetToken = tokenResult.rows[0];

    // Check if token was already used
    if (resetToken.used_at) {
      res.status(400).json({ error: 'Reset token has already been used' });
      return;
    }

    // Check if token is expired
    if (new Date(resetToken.expires_at) < new Date()) {
      res.status(400).json({ error: 'Reset token has expired' });
      return;
    }

    // Hash new password and update user, revoke all refresh tokens
    const passwordHash = await hashPassword(newPassword);

    await pool.query('BEGIN');
    try {
      await pool.query(
        'UPDATE users SET password_hash = $1, updated_at = NOW() WHERE id = $2',
        [passwordHash, resetToken.user_id]
      );

      // Revoke all refresh tokens for this user
      await pool.query(
        'UPDATE refresh_tokens SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL',
        [resetToken.user_id]
      );

      // Mark reset token as used
      await pool.query(
        'UPDATE password_reset_tokens SET used_at = NOW() WHERE id = $1',
        [resetToken.id]
      );

      await pool.query('COMMIT');
    } catch (err) {
      await pool.query('ROLLBACK');
      throw err;
    }

    res.json({ message: 'Password reset successfully' });
  } catch (error) {
    console.error('Password reset confirm error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;

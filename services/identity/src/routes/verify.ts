/**
 * POST /verify - Email verification endpoint.
 */

import { Router, type Request, type Response } from 'express';
import { hashToken } from '@taskflow/shared';
import { getPool } from '../db.js';

const router = Router();

router.post('/verify', async (req: Request, res: Response) => {
  try {
    const { token } = req.body;

    if (!token) {
      res.status(400).json({ error: 'Verification token is required' });
      return;
    }

    const pool = getPool();
    const tokenHash = hashToken(token);

    // Find the verification token
    const tokenResult = await pool.query(
      `SELECT id, user_id, expires_at, used_at
       FROM email_verification_tokens
       WHERE token_hash = $1`,
      [tokenHash]
    );

    if (tokenResult.rows.length === 0) {
      res.status(400).json({ error: 'Invalid or expired verification token' });
      return;
    }

    const verificationToken = tokenResult.rows[0];

    // Check if token was already used
    if (verificationToken.used_at) {
      res.status(400).json({ error: 'Verification token has already been used' });
      return;
    }

    // Check if token is expired
    if (new Date(verificationToken.expires_at) < new Date()) {
      res.status(400).json({ error: 'Verification token has expired' });
      return;
    }

    // Mark user as verified and token as used
    await pool.query('BEGIN');
    try {
      await pool.query(
        'UPDATE users SET email_verified = TRUE, updated_at = NOW() WHERE id = $1',
        [verificationToken.user_id]
      );
      await pool.query(
        'UPDATE email_verification_tokens SET used_at = NOW() WHERE id = $1',
        [verificationToken.id]
      );
      await pool.query('COMMIT');
    } catch (err) {
      await pool.query('ROLLBACK');
      throw err;
    }

    // TODO: Replace with real EventPublisher when outbox implementation is added (ADR-004/ADR-008)
    console.log(JSON.stringify({
      event: 'user.verified',
      payload: { userId: verificationToken.user_id },
      timestamp: new Date().toISOString(),
    }));

    res.json({ message: 'Email verified successfully' });
  } catch (error) {
    console.error('Verification error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;

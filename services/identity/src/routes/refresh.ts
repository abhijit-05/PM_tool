/**
 * POST /refresh - Token refresh endpoint with rotation.
 */

import { Router, type Request, type Response } from 'express';
import { signAccessToken, generateRefreshToken, hashToken } from '@taskflow/shared';
import { getPool } from '../db.js';

const router = Router();

router.post('/refresh', async (req: Request, res: Response) => {
  try {
    const { refreshToken } = req.body;

    if (!refreshToken) {
      res.status(400).json({ error: 'Refresh token is required' });
      return;
    }

    const pool = getPool();
    const tokenHash = hashToken(refreshToken);

    // Find the refresh token
    const tokenResult = await pool.query(
      `SELECT id, user_id, expires_at, revoked_at
       FROM refresh_tokens
       WHERE token_hash = $1`,
      [tokenHash]
    );

    if (tokenResult.rows.length === 0) {
      res.status(401).json({ error: 'Invalid refresh token' });
      return;
    }

    const storedToken = tokenResult.rows[0];

    // Check if token was already revoked (token reuse detection)
    if (storedToken.revoked_at) {
      // Revoke ALL refresh tokens for this user (security measure)
      await pool.query(
        'UPDATE refresh_tokens SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL',
        [storedToken.user_id]
      );
      res.status(401).json({ error: 'Refresh token has been revoked' });
      return;
    }

    // Check if token is expired
    if (new Date(storedToken.expires_at) < new Date()) {
      res.status(401).json({ error: 'Refresh token has expired' });
      return;
    }

    // Get user info for new access token
    const userResult = await pool.query(
      'SELECT id, email FROM users WHERE id = $1',
      [storedToken.user_id]
    );

    if (userResult.rows.length === 0) {
      res.status(401).json({ error: 'User not found' });
      return;
    }

    const user = userResult.rows[0];

    // Generate new access token
    const privateKey = process.env.JWT_PRIVATE_KEY;
    if (!privateKey) {
      res.status(500).json({ error: 'Server configuration error' });
      return;
    }

    const accessTokenExpiry = parseInt(process.env.JWT_ACCESS_TOKEN_EXPIRY || '900', 10);
    const accessToken = await signAccessToken(
      { sub: user.id, email: user.email },
      privateKey,
      accessTokenExpiry
    );

    // Revoke old refresh token and generate new one
    await pool.query('BEGIN');
    try {
      await pool.query(
        'UPDATE refresh_tokens SET revoked_at = NOW() WHERE id = $1',
        [storedToken.id]
      );

      const newRefreshToken = generateRefreshToken();
      const newRefreshTokenHash = hashToken(newRefreshToken);
      const refreshExpiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);

      await pool.query(
        `INSERT INTO refresh_tokens (user_id, token_hash, expires_at)
         VALUES ($1, $2, $3)`,
        [user.id, newRefreshTokenHash, refreshExpiresAt]
      );

      await pool.query('COMMIT');

      res.json({
        accessToken,
        refreshToken: newRefreshToken,
      });
    } catch (err) {
      await pool.query('ROLLBACK');
      throw err;
    }
  } catch (error) {
    console.error('Refresh error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;

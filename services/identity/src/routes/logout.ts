/**
 * POST /logout - Logout endpoint (revoke refresh token).
 */

import { Router, type Request, type Response } from 'express';
import { hashToken } from '@taskflow/shared';
import { getPool } from '../db.js';

const router = Router();

router.post('/logout', async (req: Request, res: Response) => {
  try {
    const { refreshToken } = req.body;

    if (!refreshToken) {
      res.status(400).json({ error: 'Refresh token is required' });
      return;
    }

    const pool = getPool();
    const tokenHash = hashToken(refreshToken);

    // Revoke the refresh token
    const result = await pool.query(
      `UPDATE refresh_tokens
       SET revoked_at = NOW()
       WHERE token_hash = $1 AND revoked_at IS NULL
       RETURNING id`,
      [tokenHash]
    );

    if (result.rows.length === 0) {
      // Token not found or already revoked - still return success
      res.json({ message: 'Logged out successfully' });
      return;
    }

    res.json({ message: 'Logged out successfully' });
  } catch (error) {
    console.error('Logout error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;

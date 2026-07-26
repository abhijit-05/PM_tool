/**
 * POST /login - User login endpoint.
 */

import { Router, type Request, type Response } from 'express';
import { comparePassword, signAccessToken, generateRefreshToken, hashToken } from '@taskflow/shared';
import { getPool } from '../db.js';

const router = Router();

router.post('/login', async (req: Request, res: Response) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      res.status(400).json({ error: 'Email and password are required' });
      return;
    }

    const pool = getPool();

    // Find user by email
    const userResult = await pool.query(
      `SELECT id, email, password_hash, email_verified, display_name, avatar_url
       FROM users
       WHERE email = $1`,
      [email.toLowerCase()]
    );

    if (userResult.rows.length === 0) {
      // Generic error to prevent email enumeration
      res.status(401).json({ error: 'Invalid email or password' });
      return;
    }

    const user = userResult.rows[0];

    // Check password
    const passwordValid = await comparePassword(password, user.password_hash);
    if (!passwordValid) {
      res.status(401).json({ error: 'Invalid email or password' });
      return;
    }

    // Check email verification
    if (!user.email_verified) {
      res.status(401).json({
        error: 'Please verify your email before logging in',
        code: 'EMAIL_NOT_VERIFIED',
      });
      return;
    }

    // Generate access token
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

    // Generate and store refresh token
    const refreshToken = generateRefreshToken();
    const refreshTokenHash = hashToken(refreshToken);
    const refreshExpiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000); // 30 days

    await pool.query(
      `INSERT INTO refresh_tokens (user_id, token_hash, expires_at)
       VALUES ($1, $2, $3)`,
      [user.id, refreshTokenHash, refreshExpiresAt]
    );

    res.json({
      accessToken,
      refreshToken,
      user: {
        id: user.id,
        email: user.email,
        displayName: user.display_name,
        avatarUrl: user.avatar_url,
      },
    });
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;

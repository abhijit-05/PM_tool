/**
 * POST /register - User registration endpoint.
 */

import { Router, type Request, type Response } from 'express';
import { hashPassword, validatePasswordComplexity, generateRefreshToken, hashToken } from '@taskflow/shared';
import { getPool } from '../db.js';

const router = Router();

router.post('/register', async (req: Request, res: Response) => {
  try {
    const { email, password, displayName } = req.body;

    // Validate input
    if (!email || !password) {
      res.status(400).json({ error: 'Email and password are required' });
      return;
    }

    // Validate email format
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      res.status(400).json({ error: 'Invalid email format' });
      return;
    }

    // Validate password complexity
    const passwordError = validatePasswordComplexity(password);
    if (passwordError) {
      res.status(400).json({ error: passwordError });
      return;
    }

    const pool = getPool();

    // Check for existing email (non-enumerating)
    const existingUser = await pool.query(
      'SELECT id FROM users WHERE email = $1',
      [email.toLowerCase()]
    );

    if (existingUser.rows.length > 0) {
      // Return same response as success to prevent enumeration
      res.status(201).json({ message: 'Registration successful. Please check your email to verify your account.' });
      return;
    }

    // Hash password and create user
    const passwordHash = await hashPassword(password);
    const result = await pool.query(
      `INSERT INTO users (email, password_hash, display_name, email_verified)
       VALUES ($1, $2, $3, FALSE)
       RETURNING id, email, display_name, email_verified, created_at`,
      [email.toLowerCase(), passwordHash, displayName || email.split('@')[0]]
    );

    const user = result.rows[0];

    // Generate verification token
    const verificationToken = generateRefreshToken();
    const tokenHash = hashToken(verificationToken);
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24 hours

    await pool.query(
      `INSERT INTO email_verification_tokens (user_id, token_hash, expires_at)
       VALUES ($1, $2, $3)`,
      [user.id, tokenHash, expiresAt]
    );

    // In dev mode, log the token (in production, send email)
    if (process.env.NODE_ENV !== 'production') {
      console.log(`[DEV] Verification token for ${email}: ${verificationToken}`);
    }

    // TODO: Replace with real EventPublisher when outbox implementation is added (ADR-004/ADR-008)
    console.log(JSON.stringify({
      event: 'user.registered',
      payload: { userId: user.id, email: user.email },
      timestamp: new Date().toISOString(),
    }));

    res.status(201).json({
      message: 'Registration successful. Please check your email to verify your account.',
      userId: user.id,
    });
  } catch (error) {
    console.error('Registration error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;

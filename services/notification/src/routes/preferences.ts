/**
 * Notification preferences routes.
 * GET / — get current user's preferences
 * PATCH / — update current user's preferences
 */
import { Router, type Response } from 'express';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.js';
import { getPreferences, updatePreferences } from '../preferences.js';

const router = Router();

// GET / — Get current user's notification preferences
router.get('/', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = req.user!.sub;
    const prefs = await getPreferences(userId);
    res.json({
      userId: prefs.userId,
      emailEnabled: prefs.emailEnabled,
    });
  } catch (error) {
    console.error('Get preferences error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// PATCH / — Update current user's notification preferences
router.patch('/', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = req.user!.sub;
    const { emailEnabled } = req.body;

    if (!emailEnabled || typeof emailEnabled !== 'object') {
      res.status(400).json({ error: 'emailEnabled object is required' });
      return;
    }

    const prefs = await updatePreferences(userId, emailEnabled);
    res.json({
      userId: prefs.userId,
      emailEnabled: prefs.emailEnabled,
    });
  } catch (error) {
    console.error('Update preferences error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;

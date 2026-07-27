/**
 * Notification routes.
 * GET / — list current user's notifications
 * PATCH /:id/read — mark notification as read
 */
import { Router, type Response } from 'express';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.js';
import { listNotifications, markNotificationRead } from '../notifications.js';

const router = Router();

// GET / — List current user's notifications
router.get('/', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = req.user!.sub;
    const limit = Math.min(parseInt(req.query.limit as string) || 50, 100);

    const notifications = await listNotifications(userId, limit);
    res.json(notifications);
  } catch (error) {
    console.error('List notifications error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// PATCH /:id/read — Mark notification as read
router.patch('/:id/read', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = req.user!.sub;
    const notificationId = String(req.params.id);

    const updated = await markNotificationRead(notificationId, userId);
    if (!updated) {
      res.status(404).json({ error: 'Notification not found' });
      return;
    }

    res.json({ message: 'Notification marked as read' });
  } catch (error) {
    console.error('Mark notification read error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;

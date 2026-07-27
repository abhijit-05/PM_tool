/**
 * Reindex routes.
 * POST /reindex — rebuild search index for a workspace
 */
import { Router, type Response } from 'express';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.js';
import { upsertIndex, removeFromIndex, removeByBoard } from '../search-index.js';
import { getPool } from '../db.js';

const router = Router();

// POST /reindex — Reindex all tasks for a workspace from source
router.post('/', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { workspaceId } = req.body;

    if (!workspaceId) {
      res.status(400).json({ error: 'workspaceId is required' });
      return;
    }

    // For pilot: clear existing index for workspace and let events repopulate
    // In production, this would call Task/Board service APIs to fetch current state
    const pool = getPool();
    await pool.query('DELETE FROM search_index WHERE workspace_id = $1', [workspaceId]);

    console.log(JSON.stringify({
      event: 'search.reindex',
      payload: { workspaceId, clearedAt: new Date().toISOString() },
      timestamp: new Date().toISOString(),
    }));

    res.json({ message: 'Index cleared for workspace. Events will repopulate.', workspaceId });
  } catch (error) {
    console.error('Reindex error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;

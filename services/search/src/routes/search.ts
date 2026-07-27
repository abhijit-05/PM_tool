/**
 * Search routes.
 * GET / — search tasks with keyword and structured filters
 */
import { Router, type Response } from 'express';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.js';
import { searchTasks, type SearchFilters } from '../search-index.js';

const WORKSPACE_SERVICE_URL = process.env.WORKSPACE_SERVICE_URL || 'http://workspace:3002';

const router = Router();

/**
 * Verify user is a member of the specified workspace via Workspace Service API.
 */
async function verifyWorkspaceMembership(workspaceId: string, userId: string, authHeader: string): Promise<boolean> {
  try {
    const response = await fetch(`${WORKSPACE_SERVICE_URL}/workspaces/${workspaceId}/members/${userId}`, {
      headers: { 'Authorization': authHeader },
    });
    return response.ok;
  } catch {
    return false;
  }
}

// GET / — Search tasks
router.get('/', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = req.user!.sub;
    const authHeader = req.headers.authorization || '';
    const {
      workspaceId,
      q,
      assignee,
      label,
      priority,
      status,
      dueBefore,
      dueAfter,
      boardId,
    } = req.query as Record<string, string>;

    if (!workspaceId) {
      res.status(400).json({ error: 'workspaceId is required' });
      return;
    }

    // Server-side workspace membership verification (NFR-5)
    const isMember = await verifyWorkspaceMembership(workspaceId, userId, authHeader);
    if (!isMember) {
      res.status(403).json({ error: 'Access denied: not a member of this workspace' });
      return;
    }

    const filters: SearchFilters = {
      workspaceId,
      query: q,
      assignee,
      label,
      priority,
      status,
      dueBefore,
      dueAfter,
      boardId,
    };

    const results = await searchTasks(filters);
    res.json(results);
  } catch (error) {
    console.error('Search error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;

/**
 * Board membership middleware for Task Service.
 * Verifies the authenticated user has access to the specified board
 * by calling Board Service API.
 */

import type { Response, NextFunction } from 'express';
import type { AuthenticatedRequest } from './auth.js';

const BOARD_SERVICE_URL = process.env.BOARD_SERVICE_URL || 'http://board:3003';

export interface BoardMembershipRequest extends AuthenticatedRequest {
  boardWorkspaceId?: string;
}

/**
 * Middleware that verifies the user is a member of the workspace that owns the board.
 * Uses the board's workspace_id for downstream checks.
 */
export function requireBoardMembership(req: BoardMembershipRequest, res: Response, next: NextFunction): Promise<void> {
  const userId = req.user?.sub;
  const boardId = req.params.boardId;

  if (!userId) {
    res.status(401).json({ error: 'Authentication required' });
    return Promise.resolve();
  }

  if (!boardId) {
    res.status(400).json({ error: 'Board ID required' });
    return Promise.resolve();
  }

  // Call Board Service to get board info (which includes workspace_id)
  return fetch(`${BOARD_SERVICE_URL}/boards/${boardId}`, {
    headers: {
      'Authorization': req.headers.authorization || '',
      'Content-Type': 'application/json',
    },
  })
    .then((response) => {
      if (!response.ok) {
        res.status(403).json({ error: 'Access denied to this board' });
        return;
      }
      return response.json();
    })
    .then((data: any) => {
      if (data && data.workspaceId) {
        req.boardWorkspaceId = data.workspaceId;
        next();
      }
    })
    .catch((error) => {
      console.error('Board membership check failed:', error);
      res.status(502).json({ error: 'Failed to verify board access' });
    });
}

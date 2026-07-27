/**
 * Membership middleware for Board Service.
 * Verifies the authenticated user is a member of the specified workspace
 * by calling Workspace Service API.
 */

import type { Response, NextFunction } from 'express';
import type { AuthenticatedRequest } from './auth.js';

const WORKSPACE_SERVICE_URL = process.env.WORKSPACE_SERVICE_URL || 'http://workspace:3002';

export interface MembershipRequest extends AuthenticatedRequest {
  workspaceRole?: string;
}

/**
 * Middleware that verifies the user is a member of the workspace specified in req.params.wsId.
 * Attaches the user's role to req.workspaceRole.
 */
export function requireMembership(req: MembershipRequest, res: Response, next: NextFunction): Promise<void> {
  const userId = req.user?.sub;
  const workspaceId = req.params.wsId;

  if (!userId) {
    res.status(401).json({ error: 'Authentication required' });
    return Promise.resolve();
  }

  if (!workspaceId) {
    res.status(400).json({ error: 'Workspace ID required' });
    return Promise.resolve();
  }

  // Call Workspace Service to verify membership
  return fetch(`${WORKSPACE_SERVICE_URL}/workspaces/${workspaceId}/members/${userId}`, {
    headers: {
      'Authorization': req.headers.authorization || '',
      'Content-Type': 'application/json',
    },
  })
    .then((response) => {
      if (!response.ok) {
        if (response.status === 404) {
          res.status(403).json({ error: 'Not a member of this workspace' });
        } else {
          res.status(502).json({ error: 'Failed to verify workspace membership' });
        }
        return;
      }
      return response.json();
    })
    .then((data: any) => {
      if (data && data.role) {
        req.workspaceRole = data.role;
        next();
      }
    })
    .catch((error) => {
      console.error('Membership check failed:', error);
      res.status(502).json({ error: 'Failed to verify workspace membership' });
    });
}

/**
 * Middleware that requires the user to have one of the specified roles.
 * Must be used after requireMembership.
 */
export function requireRole(...allowedRoles: string[]) {
  return (req: MembershipRequest, res: Response, next: NextFunction) => {
    if (!req.workspaceRole || !allowedRoles.includes(req.workspaceRole)) {
      res.status(403).json({ error: 'Insufficient permissions' });
      return;
    }
    next();
  };
}

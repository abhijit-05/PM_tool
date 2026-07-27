/**
 * Handles workspace.invite_sent events — creates notification for invited user.
 */
import { createNotification } from '../notifications.js';
import { isEmailEnabled } from '../preferences.js';

export async function handleWorkspaceInvite(payload: Record<string, unknown>): Promise<void> {
  const invitedUserId = payload.invitedUserId as string;
  const workspaceName = (payload.workspaceName as string) ?? 'a workspace';
  const invitedBy = (payload.invitedBy as string) ?? 'Someone';

  if (!invitedUserId) return;

  await createNotification({
    userId: invitedUserId,
    eventType: 'workspace.invite_sent',
    title: 'Workspace invitation',
    body: `${invitedBy} invited you to "${workspaceName}"`,
    metadata: {
      workspaceId: payload.workspaceId,
      workspaceName,
      invitedBy,
    },
  });

  const emailOn = await isEmailEnabled(invitedUserId, 'workspace.invite_sent');
  if (emailOn) {
    console.log(JSON.stringify({
      email: true,
      to: invitedUserId,
      subject: `You've been invited to "${workspaceName}"`,
      eventType: 'workspace.invite_sent',
    }));
  }
}

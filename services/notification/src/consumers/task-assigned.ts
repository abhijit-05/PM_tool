/**
 * Handles task.assigned events — creates notification for the assignee.
 */
import { createNotification } from '../notifications.js';
import { isEmailEnabled } from '../preferences.js';

export async function handleTaskAssigned(payload: Record<string, unknown>): Promise<void> {
  const assigneeId = payload.assigneeId as string;
  const taskId = payload.taskId as string;
  const taskTitle = payload.taskTitle as string;
  const assignedBy = payload.assignedBy as string;

  if (!assigneeId || !taskId) return;

  await createNotification({
    userId: assigneeId,
    eventType: 'task.assigned',
    title: 'You were assigned a task',
    body: `You were assigned to "${taskTitle ?? 'Untitled task'}"`,
    metadata: { taskId, assignedBy },
  });

  // Stub: log email if enabled
  const emailOn = await isEmailEnabled(assigneeId, 'task.assigned');
  if (emailOn) {
    console.log(JSON.stringify({
      email: true,
      to: assigneeId,
      subject: `You were assigned to "${taskTitle}"`,
      eventType: 'task.assigned',
    }));
  }
}

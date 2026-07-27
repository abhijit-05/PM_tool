/**
 * Handles task.due_soon events — creates notifications for assignees.
 */
import { createNotification } from '../notifications.js';
import { isEmailEnabled } from '../preferences.js';

export async function handleTaskDueSoon(payload: Record<string, unknown>): Promise<void> {
  const taskTitle = (payload.taskTitle as string) ?? 'Untitled task';
  const dueDate = payload.dueDate as string;
  const assigneeIds = (payload.assigneeIds as string[]) ?? [];

  for (const assigneeId of assigneeIds) {
    await createNotification({
      userId: assigneeId,
      eventType: 'task.due_soon',
      title: 'Task due soon',
      body: `"${taskTitle}" is due ${dueDate ? `on ${dueDate}` : 'soon'}`,
      metadata: { taskId: payload.taskId, dueDate },
    });

    const emailOn = await isEmailEnabled(assigneeId, 'task.due_soon');
    if (emailOn) {
      console.log(JSON.stringify({
        email: true,
        to: assigneeId,
        subject: `Task "${taskTitle}" is due soon`,
        eventType: 'task.due_soon',
      }));
    }
  }
}

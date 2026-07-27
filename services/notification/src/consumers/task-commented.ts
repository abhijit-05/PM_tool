/**
 * Handles task.commented events — creates notifications for mentioned users.
 */
import { createNotification } from '../notifications.js';
import { isEmailEnabled } from '../preferences.js';

export async function handleTaskCommented(payload: Record<string, unknown>): Promise<void> {
  const taskId = payload.taskId as string;
  const commentId = payload.commentId as string;
  const authorId = payload.authorId as string;
  const mentions = (payload.mentions as string[]) ?? [];
  const taskTitle = (payload.taskTitle as string) ?? 'a task';
  const bodyExcerpt = (payload.bodyExcerpt as string) ?? '';

  // Notify each mentioned user
  for (const mention of mentions) {
    // For now, use mention as userId (in production, resolve username → userId)
    await createNotification({
      userId: mention,
      eventType: 'task.commented',
      title: 'You were mentioned in a comment',
      body: `${authorId} mentioned you in "${taskTitle}": ${bodyExcerpt.slice(0, 200)}`,
      metadata: { taskId, commentId, authorId, mention },
    });

    const emailOn = await isEmailEnabled(mention, 'task.commented');
    if (emailOn) {
      console.log(JSON.stringify({
        email: true,
        to: mention,
        subject: `You were mentioned in "${taskTitle}"`,
        eventType: 'task.commented',
      }));
    }
  }
}

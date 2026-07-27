/**
 * Handles task-related events for search index maintenance.
 * task.created, task.status_changed, task.assigned, task.commented → upsert
 * task deleted → remove
 */
import { upsertIndex, removeFromIndex } from '../search-index.js';

export async function handleTaskEvent(eventType: string, payload: Record<string, unknown>): Promise<void> {
  const taskId = payload.taskId as string;

  if (!taskId) return;

  // Handle deletion events
  if (eventType === 'task.deleted' || eventType === 'board.deleted') {
    if (eventType === 'board.deleted') {
      // Board deleted — remove all tasks for that board is handled by board-event consumer
      return;
    }
    await removeFromIndex(taskId);
    return;
  }

  // Handle creation/update events — upsert the index entry
  if (['task.created', 'task.status_changed', 'task.assigned', 'task.commented'].includes(eventType)) {
    await upsertIndex({
      taskId,
      workspaceId: (payload.workspaceId as string) ?? '',
      boardId: (payload.boardId as string) ?? '',
      title: (payload.title as string) ?? 'Untitled',
      description: (payload.description as string) ?? null,
      priority: (payload.priority as string) ?? 'medium',
      status: (payload.status as string) ?? 'backlog',
      dueDate: (payload.dueDate as string) ?? null,
      assigneeIds: (payload.assigneeIds as string[]) ?? [],
      labelIds: (payload.labelIds as string[]) ?? [],
    });
  }
}

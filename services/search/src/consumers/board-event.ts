/**
 * Handles board.deleted events — removes all tasks for that board from the search index.
 */
import { removeByBoard } from '../search-index.js';

export async function handleBoardEvent(eventType: string, payload: Record<string, unknown>): Promise<void> {
  if (eventType === 'board.deleted') {
    const boardId = payload.boardId as string;
    if (boardId) {
      await removeByBoard(boardId);
    }
  }
}

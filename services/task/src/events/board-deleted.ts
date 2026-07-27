/**
 * Handler for board.deleted event.
 * Soft-deletes all tasks belonging to the deleted board.
 */

import { getPool } from '../db.js';

export async function handleBoardDeleted(payload: { boardId: string }): Promise<void> {
  const pool = getPool();

  const result = await pool.query(
    `UPDATE tasks SET deleted_at = NOW(), updated_at = NOW()
     WHERE board_id = $1 AND deleted_at IS NULL`,
    [payload.boardId]
  );

  console.log(`Cascade soft-deleted ${result.rowCount} tasks for board ${payload.boardId}`);
}

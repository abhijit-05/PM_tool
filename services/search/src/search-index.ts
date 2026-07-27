/**
 * Search index CRUD operations.
 * Maintains a denormalized tsvector-based index for full-text search.
 */
import { getPool } from './db.js';

export interface SearchResult {
  taskId: string;
  boardId: string;
  title: string;
  description: string | null;
  priority: string;
  status: string;
  dueDate: Date | null;
  assigneeIds: string[];
  labelIds: string[];
  rank: number;
}

export interface SearchFilters {
  workspaceId: string;
  query?: string;
  assignee?: string;
  label?: string;
  priority?: string;
  status?: string;
  dueBefore?: string;
  dueAfter?: string;
  boardId?: string;
}

/**
 * Upsert a task into the search index.
 */
export async function upsertIndex(entry: {
  taskId: string;
  workspaceId: string;
  boardId: string;
  title: string;
  description?: string | null;
  priority?: string;
  status?: string;
  dueDate?: string | null;
  assigneeIds?: string[];
  labelIds?: string[];
}): Promise<void> {
  const pool = getPool();
  const searchVector = buildSearchVector(entry.title, entry.description);

  await pool.query(
    `INSERT INTO search_index (task_id, workspace_id, board_id, title, description, priority, status, due_date, assignee_ids, label_ids, search_vector)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, ${searchVector})
     ON CONFLICT (task_id) DO UPDATE SET
       title = $4, description = $5, priority = $6, status = $7, due_date = $8,
       assignee_ids = $9, label_ids = $10, search_vector = ${searchVector}, updated_at = NOW()`,
    [
      entry.taskId,
      entry.workspaceId,
      entry.boardId,
      entry.title,
      entry.description ?? null,
      entry.priority ?? 'medium',
      entry.status ?? 'backlog',
      entry.dueDate ?? null,
      entry.assigneeIds ?? [],
      entry.labelIds ?? [],
    ],
  );
}

/**
 * Remove a task from the search index.
 */
export async function removeFromIndex(taskId: string): Promise<void> {
  const pool = getPool();
  await pool.query('DELETE FROM search_index WHERE task_id = $1', [taskId]);
}

/**
 * Remove all tasks for a board from the search index.
 */
export async function removeByBoard(boardId: string): Promise<void> {
  const pool = getPool();
  await pool.query('DELETE FROM search_index WHERE board_id = $1', [boardId]);
}

/**
 * Search tasks with full-text search and structured filters.
 */
export async function searchTasks(filters: SearchFilters): Promise<SearchResult[]> {
  const pool = getPool();
  const conditions: string[] = ['workspace_id = $1'];
  const params: unknown[] = [filters.workspaceId];
  let paramIndex = 2;

  // Text search using tsvector
  if (filters.query && filters.query.trim()) {
    conditions.push(`search_vector @@ plainto_tsquery('english', $${paramIndex})`);
    params.push(filters.query.trim());
    paramIndex++;
  }

  // Structured filters
  if (filters.assignee) {
    conditions.push(`$${paramIndex} = ANY(assignee_ids)`);
    params.push(filters.assignee);
    paramIndex++;
  }

  if (filters.label) {
    conditions.push(`$${paramIndex} = ANY(label_ids)`);
    params.push(filters.label);
    paramIndex++;
  }

  if (filters.priority) {
    conditions.push(`priority = $${paramIndex}`);
    params.push(filters.priority);
    paramIndex++;
  }

  if (filters.status) {
    conditions.push(`status = $${paramIndex}`);
    params.push(filters.status);
    paramIndex++;
  }

  if (filters.dueBefore) {
    conditions.push(`due_date <= $${paramIndex}`);
    params.push(filters.dueBefore);
    paramIndex++;
  }

  if (filters.dueAfter) {
    conditions.push(`due_date >= $${paramIndex}`);
    params.push(filters.dueAfter);
    paramIndex++;
  }

  if (filters.boardId) {
    conditions.push(`board_id = $${paramIndex}`);
    params.push(filters.boardId);
    paramIndex++;
  }

  const whereClause = conditions.join(' AND ');

  // If text search, use ts_rank; otherwise just order by updated_at
  const rankSelect = filters.query && filters.query.trim()
    ? `ts_rank(search_vector, plainto_tsquery('english', $2)) AS rank,`
    : `0 AS rank,`;

  const result = await pool.query(
    `SELECT task_id, board_id, title, description, priority, status, due_date,
            assignee_ids, label_ids, ${rankSelect} updated_at
     FROM search_index
     WHERE ${whereClause}
     ORDER BY ${filters.query && filters.query.trim() ? 'rank DESC' : 'updated_at DESC'}
     LIMIT 50`,
    params,
  );

  return result.rows.map((row: any) => ({
    taskId: row.task_id,
    boardId: row.board_id,
    title: row.title,
    description: row.description,
    priority: row.priority,
    status: row.status,
    dueDate: row.due_date,
    assigneeIds: row.assignee_ids,
    labelIds: row.label_ids,
    rank: parseFloat(row.rank) || 0,
  }));
}

/**
 * Build a tsvector expression from title and description.
 * Returns a SQL expression string (not a parameter).
 */
function buildSearchVector(title: string, description?: string | null): string {
  const desc = description ?? '';
  return `to_tsvector('english', ${escapeLiteral(title)} || ' ' || ${escapeLiteral(desc)})`;
}

/**
 * Escape a string for use in SQL string literal.
 */
function escapeLiteral(s: string): string {
  return `'${s.replace(/'/g, "''")}'`;
}

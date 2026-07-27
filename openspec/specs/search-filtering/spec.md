# search-filtering Specification

## Purpose
TBD - created by archiving change cap-7-search-filtering. Update Purpose after archive.
## Requirements
### Requirement: Text search
Users SHALL be able to search tasks by keyword within a workspace they belong to (FR-7.1).

#### Scenario: Search by keyword
- **WHEN** a member searches with a text query within a workspace they belong to
- **THEN** matching tasks (title/description) from that workspace are returned, ranked by relevance using PostgreSQL full-text ranking

#### Scenario: No results
- **WHEN** a search query matches no tasks in the workspace
- **THEN** an empty array is returned (not an error)

### Requirement: Structured filters
Users SHALL be able to filter tasks by any combination of assignee, label, priority, status, due-date range, and board scope (FR-7.2).

#### Scenario: Filter by priority and assignee
- **WHEN** a member filters by priority "high" and assignee "user-123"
- **THEN** only tasks matching both criteria from the member's workspaces are returned

#### Scenario: Filter by due-date range
- **WHEN** a member filters by dueBefore and dueAfter dates
- **THEN** only tasks with due dates within that range are returned

#### Scenario: Scope to a specific board
- **WHEN** a member provides a boardId filter
- **THEN** only tasks belonging to that board are returned

### Requirement: Index maintenance
The search index SHALL be kept current via event consumption within a bounded delay (FR-7.3).

#### Scenario: Task created
- **WHEN** a task creation event is consumed
- **THEN** the search index is updated to include the new task

#### Scenario: Task updated
- **WHEN** a task update event is consumed
- **THEN** the search index entry for that task is updated

#### Scenario: Task deleted
- **WHEN** a task deletion event is consumed
- **THEN** the search index entry for that task is removed

#### Scenario: Board deleted
- **WHEN** a board deletion event is consumed
- **THEN** all search index entries for tasks belonging to that board are removed

### Requirement: Authorization enforcement
Search results SHALL be constrained server-side to the requester's workspace memberships (NFR-5).

#### Scenario: Cross-workspace isolation
- **WHEN** a search request is made
- **THEN** results are always constrained to workspaces the requester belongs to, never relying on client-supplied workspace filters alone

### Requirement: Reindex capability
The system SHALL provide a mechanism to rebuild the search index from source data (FR-7.3).

#### Scenario: Backfill index
- **WHEN** an administrator triggers a reindex for a workspace
- **THEN** the search index is rebuilt from the current state of tasks in that workspace


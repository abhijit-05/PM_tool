# task-management Specification

## Purpose
TBD - created by archiving change cap-4-task-management. Update Purpose after archive.

## ADDED Requirements

### Requirement: Task creation
A workspace member with board access SHALL be able to create a task on a board with at least a title.

#### Scenario: Create task
- **WHEN** a member creates a task on a board with a title
- **THEN** the task is created in the specified column (or the first column of the board if none specified)
- **AND** `created_at` and `updated_at` timestamps are set to the current time

#### Scenario: Task title required
- **WHEN** a task creation request is missing a title or has an empty title
- **THEN** the request is rejected with 400 Bad Request

#### Scenario: Non-member cannot create task
- **WHEN** a user who is not a member of the board's workspace attempts to create a task
- **THEN** the request is rejected with 403 Forbidden

### Requirement: Status transitions
A workspace member with board access SHALL be able to move a task between columns on the same board.

#### Scenario: Move task between columns
- **WHEN** a member moves a task to a different column on the same board
- **THEN** the task's column is updated
- **AND** a `task.status_changed` event is published with the old and new column IDs

#### Scenario: Move task to column on different board (rejected)
- **WHEN** a member attempts to move a task to a column on a different board
- **THEN** the request is rejected with 400 Bad Request

### Requirement: Task editing
A workspace member with board access SHALL be able to update task fields.

#### Scenario: Edit task fields
- **WHEN** a member updates title, description, due date, or priority
- **THEN** the changes are persisted and `updated_at` is refreshed

#### Scenario: Task not found
- **WHEN** a member requests a task that does not exist or is soft-deleted
- **THEN** the request returns 404 Not Found

### Requirement: Assignment
A workspace member with board access SHALL be able to assign workspace members to a task.

#### Scenario: Assign member
- **WHEN** a member assigns a workspace member to a task
- **THEN** the assignment is recorded
- **AND** a `task.assigned` event is published for the new assignee

#### Scenario: Remove assignment
- **WHEN** a member removes an assignee from a task
- **THEN** the assignment record is deleted

#### Scenario: List task assignees
- **WHEN** a member requests the assignees of a task
- **THEN** all current assignees are returned

### Requirement: Labels
A workspace member SHALL be able to create workspace-scoped labels and apply them to tasks.

#### Scenario: Create label
- **WHEN** a member creates a label with a name and color in a workspace
- **THEN** the label is created with the specified name and color

#### Scenario: Apply label to task
- **WHEN** a member applies an existing label to a task
- **THEN** the label association is recorded

#### Scenario: Remove label from task
- **WHEN** a member removes a label from a task
- **THEN** the label association is deleted

### Requirement: Task listing
A workspace member with board access SHALL be able to list tasks on a board.

#### Scenario: List tasks on board
- **WHEN** a member requests tasks for a board
- **THEN** only non-deleted tasks belonging to that board are returned

#### Scenario: List tasks by column
- **WHEN** a member requests tasks for a specific column
- **THEN** only non-deleted tasks in that column are returned

### Requirement: Task deletion
A workspace member with board access SHALL be able to soft-delete a task.

#### Scenario: Delete task
- **WHEN** a member deletes a task
- **THEN** the task is soft-deleted (`deleted_at` timestamp set)
- **AND** the task is excluded from default views

### Requirement: Board deletion cascade
When a board is deleted, all tasks belonging to that board SHALL be soft-deleted.

#### Scenario: Board deleted event received
- **WHEN** a `board.deleted` event is received
- **THEN** all non-deleted tasks belonging to that board are soft-deleted

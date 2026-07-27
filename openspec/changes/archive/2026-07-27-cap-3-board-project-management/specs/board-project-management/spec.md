# board-project-management Specification

## Purpose
TBD - created by archiving change cap-3-board-project-management. Update Purpose after archive.

## ADDED Requirements

### Requirement: Board creation with default columns
An authenticated workspace member SHALL be able to create a board with a name. The board is created with a default set of columns (Backlog, In Progress, Done).

#### Scenario: Create board
- **WHEN** an authenticated workspace member creates a board with a name
- **THEN** the board is created in the specified workspace with the given name
- **AND** three default columns are created in order: Backlog (position 1), In Progress (position 2), Done (position 3)
- **AND** the board is returned with its default columns

#### Scenario: Non-member cannot create board
- **WHEN** a user who is not a member of the workspace attempts to create a board
- **THEN** the request is rejected with 403 Forbidden

#### Scenario: Board name required
- **WHEN** a board creation request is missing a name or has an empty name
- **THEN** the request is rejected with 400 Bad Request

### Requirement: Column management
Board owners and admins SHALL be able to add, rename, reorder, and remove columns from a board.

#### Scenario: Add column
- **WHEN** a workspace member adds a column to a board
- **THEN** the column is appended at the end of the column list (highest position)
- **AND** the column is returned with its position

#### Scenario: Rename column
- **WHEN** a workspace member renames a column
- **THEN** the column name is updated and reflected on next fetch

#### Scenario: Reorder columns
- **WHEN** a workspace member provides a new position ordering for columns
- **THEN** all column positions are updated atomically to reflect the new order

#### Scenario: Remove column with no tasks
- **WHEN** a workspace member removes a column that has no tasks
- **THEN** the column is deleted

#### Scenario: Remove column with tasks (rejected)
- **WHEN** a workspace member attempts to remove a column that contains tasks
- **THEN** the request is rejected with 409 Conflict and a message indicating tasks must be reassigned first

### Requirement: Board listing scoped to workspace membership
A workspace member SHALL only see boards belonging to workspaces they belong to.

#### Scenario: List boards in workspace
- **WHEN** an authenticated workspace member requests boards for a workspace
- **THEN** only boards belonging to that workspace are returned
- **AND** archived boards are excluded from the default listing

#### Scenario: Non-member cannot list boards
- **WHEN** a user who is not a member of the workspace requests boards
- **THEN** the request is rejected with 403 Forbidden

### Requirement: Board retrieval
A workspace member SHALL be able to retrieve a board by its ID, provided they are a member of the board's workspace.

#### Scenario: Get board by ID
- **WHEN** an authenticated workspace member requests a board by ID
- **THEN** the board is returned with its columns (ordered by position)

#### Scenario: Non-member cannot get board
- **WHEN** a user who is not a member of the board's workspace requests the board
- **THEN** the request is rejected with 404 Not Found

#### Scenario: Archived board still accessible
- **WHEN** a workspace member requests an archived board by its ID
- **THEN** the board is returned (archival only affects listing, not direct access)

### Requirement: Board updates
A workspace member with Owner or Admin role SHALL be able to update board details.

#### Scenario: Update board name
- **WHEN** an Owner or Admin updates the board name
- **THEN** the change is persisted and reflected on next fetch

#### Scenario: Member cannot update board
- **WHEN** a Member attempts to update board details
- **THEN** the request is rejected with 403 Forbidden

### Requirement: Board archive
A workspace member with Owner or Admin role SHALL be able to archive a board, hiding it from default board listings.

#### Scenario: Archive board
- **WHEN** an Owner or Admin archives a board
- **THEN** the board's `archived_at` timestamp is set
- **AND** the board is hidden from default board listings
- **AND** the board remains accessible directly by ID

#### Scenario: Member cannot archive board
- **WHEN** a Member attempts to archive a board
- **THEN** the request is rejected with 403 Forbidden

### Requirement: Board deletion
A workspace member with Owner role SHALL be able to soft-delete a board.

#### Scenario: Delete board
- **WHEN** an Owner deletes a board
- **THEN** the board is soft-deleted (`deleted_at` timestamp set)
- **AND** a `board.deleted` event is published so dependent services can cascade

#### Scenario: Non-Owner cannot delete board
- **WHEN** an Admin or Member attempts to delete a board
- **THEN** the request is rejected with 403 Forbidden

#### Scenario: Deleted board not accessible
- **WHEN** a user requests a soft-deleted board by ID
- **THEN** the request returns 404 Not Found

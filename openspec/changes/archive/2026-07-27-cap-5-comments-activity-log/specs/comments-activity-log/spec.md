# comments-activity-log Specification

## Purpose
TBD - created by archiving change cap-5-comments-activity-log. Update Purpose after archive.

## ADDED Requirements

### Requirement: Adding comments
A workspace member with board access SHALL be able to add a comment to a task.

#### Scenario: Add comment
- **WHEN** a member adds a comment with a body to a task
- **THEN** the comment is stored with the author's user ID and a timestamp
- **AND** a `task.commented` event is published with the comment body and any parsed @mentions

#### Scenario: Comment body required
- **WHEN** a comment creation request has an empty or missing body
- **THEN** the request is rejected with 400 Bad Request

### Requirement: Editing comments
A comment's author SHALL be able to edit their own comment.

#### Scenario: Edit own comment
- **WHEN** the comment's author updates the comment body
- **THEN** the change is persisted and `edited_at` timestamp is set

#### Scenario: Cannot edit others' comments
- **WHEN** a user who is not the author attempts to edit a comment
- **THEN** the request returns 404 Not Found (to avoid leaking authorship)

### Requirement: Deleting comments
A comment's author SHALL be able to delete their own comment.

#### Scenario: Delete own comment
- **WHEN** the comment's author deletes their comment
- **THEN** the comment is soft-deleted (deleted_at timestamp set)

#### Scenario: Cannot delete others' comments
- **WHEN** a user who is not the author attempts to delete a comment
- **THEN** the request returns 404 Not Found

### Requirement: Mentions in comments
The system SHALL parse @mention patterns in comment bodies for event integration.

#### Scenario: @mention in comment
- **WHEN** a comment body contains `@username` patterns for valid workspace members
- **THEN** the parsed mentions are included in the `task.commented` event payload

### Requirement: Activity log
The system SHALL maintain an immutable, append-only activity log for each task.

#### Scenario: Automatic activity entries
- **WHEN** a task is created, its status changes, it is assigned, commented on, or its due date changes
- **THEN** an activity_log entry is appended with the event type, actor, and a JSON payload

#### Scenario: Activity log listing
- **WHEN** a member requests the activity log for a task
- **THEN** all activity entries for that task are returned in reverse chronological order

#### Scenario: Immutability
- **WHEN** any client attempts to modify or delete an activity_log entry
- **THEN** the request is rejected — no update or delete endpoints exist

### Requirement: Listing comments
A workspace member with board access SHALL be able to list comments on a task.

#### Scenario: List comments
- **WHEN** a member requests comments for a task
- **THEN** all non-deleted comments are returned in chronological order with author info

# workspace-team-management Specification

## Purpose
Implements workspace CRUD, membership management with role-based access, invitation flow, and workspace soft-delete. Owned by Workspace Service. Satisfies FR-2.1–FR-2.6, NFR-5.

## ADDED Requirements

### Requirement: Workspace creation
An authenticated user SHALL be able to create a workspace with a name. The creator is automatically added as Owner.

#### Scenario: Create workspace
- **WHEN** an authenticated user creates a workspace with a name
- **THEN** the workspace is created and the creator is added as a member with role Owner
- **AND** a `workspace.member_added` event is published for the creator

### Requirement: Invitations
An Owner or Admin SHALL be able to invite email addresses with a specified role. Invited users receive an email with an accept link.

#### Scenario: Invite member
- **WHEN** an Owner or Admin invites an email address with a role
- **THEN** an invitation record is created with a unique token and expiry
- **AND** a `workspace.invite_sent` event is published
- **AND** an invitation email is sent (or logged in dev mode)

#### Scenario: Accept invitation
- **WHEN** the invited user accepts with a valid, unexpired token
- **THEN** a membership record is created with the invited role
- **AND** the invitation is marked as accepted
- **AND** a `workspace.member_added` event is published

#### Scenario: Decline invitation
- **WHEN** the invited user declines
- **THEN** the invitation is marked as declined
- **AND** no membership is created

#### Scenario: Expired invitation
- **WHEN** an invitation token has expired
- **THEN** the accept request is rejected with an actionable error

### Requirement: Role management
Roles SHALL be enforced on all workspace management operations.

#### Scenario: Owner/Admin changes member role
- **WHEN** an Owner or Admin changes another member's role
- **THEN** the change takes effect immediately

#### Scenario: Member cannot manage roles
- **WHEN** a Member attempts to change a member's role or remove a member
- **THEN** the request is rejected with 403 Forbidden

#### Scenario: Protect last Owner
- **WHEN** an attempt is made to remove or demote the last remaining Owner
- **THEN** the request is rejected with a clear error message

### Requirement: Workspace listing
An authenticated user SHALL be able to list only workspaces they belong to.

#### Scenario: List my workspaces
- **WHEN** an authenticated user requests their workspaces
- **THEN** only workspaces they are a member of are returned, with their role in each

### Requirement: Workspace updates
An Owner or Admin SHALL be able to update workspace details.

#### Scenario: Update workspace name
- **WHEN** an Owner or Admin updates the workspace name
- **THEN** the change is persisted and reflected on next fetch

#### Scenario: Member cannot update workspace
- **WHEN** a Member attempts to update workspace details
- **THEN** the request is rejected with 403 Forbidden

### Requirement: Workspace deletion
An Owner SHALL be able to soft-delete a workspace after confirmation.

#### Scenario: Owner deletes workspace
- **WHEN** an Owner deletes a workspace
- **THEN** the workspace is soft-deleted (deleted_at timestamp set)
- **AND** a `workspace.deleted` event is published so dependent services can cascade

#### Scenario: Non-Owner cannot delete workspace
- **WHEN** an Admin or Member attempts to delete a workspace
- **THEN** the request is rejected with 403 Forbidden

### Requirement: Member removal
An Owner or Admin SHALL be able to remove members from a workspace.

#### Scenario: Remove member
- **WHEN** an Owner or Admin removes a member (not themselves)
- **THEN** the membership record is deleted
- **AND** a `workspace.member_removed` event is published

#### Scenario: Cannot remove last Owner
- **WHEN** an Owner attempts to remove the last remaining Owner
- **THEN** the request is rejected

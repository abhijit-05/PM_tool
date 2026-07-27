# notification-feed Specification

## Purpose
TBD - created by archiving change cap-6-notifications. Update Purpose after archive.
## Requirements
### Requirement: Event-driven notification creation
The Notification Service SHALL consume domain events from the transactional outbox and create in-app notifications for the relevant users within a bounded processing delay (FR-6.1).

#### Scenario: Assignment notification
- **WHEN** a `task.assigned` event is consumed
- **THEN** an in-app notification is created for the assignee with the task title and assigner information

#### Scenario: Mention notification
- **WHEN** a `task.commented` event is consumed and the payload includes `mentions` array
- **THEN** each mentioned user receives an in-app notification containing the comment excerpt and author

#### Scenario: Due-date notification
- **WHEN** a `task.due_soon` event is consumed
- **THEN** each assignee of the task receives an in-app notification with the task title and due date

#### Scenario: Invitation notification
- **WHEN** a `workspace.invite_sent` event is consumed
- **THEN** the invited user (if they have an account) receives an in-app notification with the workspace name and inviter information

#### Scenario: Unknown event type ignored
- **WHEN** an event with an unrecognized `event_type` is consumed
- **THEN** the event is marked as processed and no notification is created

### Requirement: Non-blocking delivery
The originating API call that produces a domain event SHALL complete without waiting on notification delivery (FR-6.4).

#### Scenario: Event production does not block caller
- **WHEN** a service produces a domain event (e.g., assigning a task)
- **THEN** the API response is returned to the caller before the Notification Service processes the event

### Requirement: Read state management
Users SHALL be able to mark notifications as read and list their own notifications (FR-6.2).

#### Scenario: List notifications
- **WHEN** a user requests their notifications
- **THEN** only that user's notifications are returned, ordered by creation time descending, with read/unread state

#### Scenario: Mark notification read
- **WHEN** a user marks a notification as read
- **THEN** the notification's `read_at` timestamp is set to the current time

#### Scenario: Notifications are user-scoped
- **WHEN** a user requests notifications
- **THEN** only notifications belonging to that user are returned — no cross-user leakage

### Requirement: Email preferences
Users SHALL be able to opt out of email notifications per event type (FR-6.3).

#### Scenario: Get preferences
- **WHEN** a user requests their notification preferences
- **THEN** the current preferences for each event type are returned, with email enabled by default

#### Scenario: Update preferences
- **WHEN** a user disables email for an event type
- **THEN** future in-app notifications of that type are still created, but no email is sent

#### Scenario: Preferences are user-scoped
- **WHEN** a user updates preferences
- **THEN** only that user's preferences are affected


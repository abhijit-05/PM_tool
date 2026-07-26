import { describe, it, expect } from 'vitest';
import { EventTopics } from '../events.js';

describe('Events module', () => {
  it('should define expected event topics', () => {
    expect(EventTopics.USER_REGISTERED).toBe('user.registered');
    expect(EventTopics.TASK_ASSIGNED).toBe('task.assigned');
    expect(EventTopics.BOARD_CREATED).toBe('board.created');
  });
});

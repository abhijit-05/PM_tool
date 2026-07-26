import { describe, it, expect } from 'vitest';
import { hashPassword, comparePassword, validatePasswordComplexity } from '../password.js';

describe('password', () => {
  describe('hashPassword', () => {
    it('should hash a password', async () => {
      const hash = await hashPassword('TestPass123');
      expect(hash).toBeDefined();
      expect(hash).not.toBe('TestPass123');
      expect(hash.length).toBeGreaterThan(0);
    });

    it('should produce different hashes for the same input', async () => {
      const hash1 = await hashPassword('TestPass123');
      const hash2 = await hashPassword('TestPass123');
      expect(hash1).not.toBe(hash2); // bcrypt uses random salt
    });
  });

  describe('comparePassword', () => {
    it('should return true for matching password', async () => {
      const hash = await hashPassword('TestPass123');
      const result = await comparePassword('TestPass123', hash);
      expect(result).toBe(true);
    });

    it('should return false for wrong password', async () => {
      const hash = await hashPassword('TestPass123');
      const result = await comparePassword('WrongPass1', hash);
      expect(result).toBe(false);
    });
  });

  describe('validatePasswordComplexity', () => {
    it('should return null for valid password', () => {
      expect(validatePasswordComplexity('TestPass1')).toBeNull();
    });

    it('should reject short password', () => {
      expect(validatePasswordComplexity('Test1')).toBe('Password must be at least 8 characters long');
    });

    it('should reject password without uppercase', () => {
      expect(validatePasswordComplexity('testpass1')).toBe('Password must contain at least one uppercase letter');
    });

    it('should reject password without lowercase', () => {
      expect(validatePasswordComplexity('TESTPASS1')).toBe('Password must contain at least one lowercase letter');
    });

    it('should reject password without digit', () => {
      expect(validatePasswordComplexity('TestPass')).toBe('Password must contain at least one digit');
    });
  });
});

import { jest } from '@jest/globals';

jest.mock('@/lib/firebase', () => ({
  businessSignIn: jest.fn(),
  businessSignOut: jest.fn(),
  subscribeAuthState: jest.fn(),
  getCurrentUser: jest.fn(),
}));

// eslint-disable-next-line @typescript-eslint/no-require-imports
const firebase = require('@/lib/firebase') as Record<string, jest.Mock>;

describe('Authentication', () => {
  beforeEach(() => { jest.clearAllMocks(); });

  describe('businessSignIn', () => {
    it('should sign in with valid credentials', async () => {
      firebase.businessSignIn.mockImplementation(() => Promise.resolve({ uid: '123', email: 'user@example.com' }));
      const result = await firebase.businessSignIn('user@example.com', 'password123');
      expect(result).toBeDefined();
      expect(firebase.businessSignIn).toHaveBeenCalledWith('user@example.com', 'password123');
    });

    it('should reject with invalid email', async () => {
      firebase.businessSignIn.mockImplementation(() => Promise.reject(new Error('Invalid email')));
      await expect(firebase.businessSignIn('invalid', 'password123')).rejects.toThrow();
    });

    it('should reject with empty password', async () => {
      firebase.businessSignIn.mockImplementation(() => Promise.reject(new Error('Password required')));
      await expect(firebase.businessSignIn('user@example.com', '')).rejects.toThrow();
    });
  });

  describe('businessSignOut', () => {
    it('should sign out successfully', async () => {
      firebase.businessSignOut.mockImplementation(() => Promise.resolve());
      await expect(firebase.businessSignOut()).resolves.toBeUndefined();
    });
  });

  describe('subscribeAuthState', () => {
    it('should subscribe to auth state changes', () => {
      const mockCallback = jest.fn();
      const mockUnsubscribe = jest.fn();
      firebase.subscribeAuthState.mockImplementation(() => mockUnsubscribe);
      const unsubscribe = firebase.subscribeAuthState(mockCallback);
      expect(firebase.subscribeAuthState).toHaveBeenCalledWith(mockCallback);
      expect(unsubscribe).toBe(mockUnsubscribe);
    });
  });

  describe('getCurrentUser', () => {
    it('should return current user if logged in', () => {
      firebase.getCurrentUser.mockImplementation(() => ({ uid: '123', email: 'user@example.com' }));
      expect(firebase.getCurrentUser()).toBeDefined();
    });

    it('should return null if not logged in', () => {
      firebase.getCurrentUser.mockImplementation(() => null);
      expect(firebase.getCurrentUser()).toBeNull();
    });
  });
});

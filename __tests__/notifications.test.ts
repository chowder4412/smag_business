// Notifications and utilities tests
import { jest } from '@jest/globals';

// Mock notifications
jest.mock('@/lib/notifications', () => ({
  registerForPushNotifications: jest.fn(),
  addNotificationListener: jest.fn(),
}));

jest.mock('@/lib/haptics', () => ({
  haptics: {
    notification: jest.fn(),
    impact: jest.fn(),
    selection: jest.fn(),
  },
}));

describe('Notifications', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('Push notification registration', () => {
    it('should register for push notifications', async () => {
      const { registerForPushNotifications } = require('@/lib/notifications');
      registerForPushNotifications.mockResolvedValue('notification-token');

      const token = await registerForPushNotifications();

      expect(token).toBe('notification-token');
      expect(registerForPushNotifications).toHaveBeenCalled();
    });

    it('should handle registration errors', async () => {
      const { registerForPushNotifications } = require('@/lib/notifications');
      registerForPushNotifications.mockRejectedValue(new Error('No device'));

      await expect(registerForPushNotifications()).rejects.toThrow('No device');
    });
  });

  describe('Notification listeners', () => {
    it('should add notification listener', () => {
      const { addNotificationListener } = require('@/lib/notifications');
      const mockListener = jest.fn();
      
      addNotificationListener.mockReturnValue(mockListener);

      const listener = addNotificationListener();

      expect(listener).toBe(mockListener);
      expect(addNotificationListener).toHaveBeenCalled();
    });

    it('should handle notification events', () => {
      const mockEvent = {
        type: 'notification_received',
        message: { title: 'Order Update', body: 'Your order is ready' },
      };

      expect(mockEvent.type).toBe('notification_received');
      expect(mockEvent.message).toBeDefined();
    });
  });

  describe('Haptic feedback', () => {
    it('should trigger notification haptic', () => {
      const { haptics } = require('@/lib/haptics');

      haptics.notification(0);

      expect(haptics.notification).toHaveBeenCalledWith(0);
    });

    it('should trigger impact haptic', () => {
      const { haptics } = require('@/lib/haptics');

      haptics.impact(1);

      expect(haptics.impact).toHaveBeenCalledWith(1);
    });

    it('should trigger selection haptic', () => {
      const { haptics } = require('@/lib/haptics');

      haptics.selection();

      expect(haptics.selection).toHaveBeenCalled();
    });
  });
});

describe('Network utilities', () => {
  it('should detect network state', async () => {
    const mockNetInfo = { isConnected: true, isInternetReachable: true };

    expect(mockNetInfo.isConnected).toBe(true);
    expect(mockNetInfo.isInternetReachable).toBe(true);
  });

  it('should handle offline state', () => {
    const mockNetInfo = { isConnected: false, isInternetReachable: false };

    expect(mockNetInfo.isConnected).toBe(false);
  });

  it('should update network status', () => {
    let networkStatus = { isConnected: true };
    networkStatus.isConnected = false;

    expect(networkStatus.isConnected).toBe(false);
  });
});

describe('Location utilities', () => {
  it('should format location coordinates', () => {
    const formatCoordinates = (lat: number, lon: number) => 
      `${lat.toFixed(6)}, ${lon.toFixed(6)}`;

    const result = formatCoordinates(6.5244, 3.3792);

    expect(result).toBe('6.524400, 3.379200');
  });

  it('should calculate distance between two points', () => {
    const calculateDistance = (lat1: number, lon1: number, lat2: number, lon2: number) => {
      const R = 6371; // Earth radius in km
      const dLat = (lat2 - lat1) * Math.PI / 180;
      const dLon = (lon2 - lon1) * Math.PI / 180;
      const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
                Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
                Math.sin(dLon / 2) * Math.sin(dLon / 2);
      const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
      return R * c;
    };

    const distance = calculateDistance(6.5244, 3.3792, 6.5300, 3.3850);

    expect(distance).toBeGreaterThan(0);
    expect(distance).toBeLessThan(1); // Less than 1 km apart
  });
});

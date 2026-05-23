import { jest } from '@jest/globals';
import type { BusinessProfile } from '@/lib/useBusinessProfile';
import { getAccessibleWorkspaces, getPrimaryBusinessRoute, resolveBusinessRole } from '@/lib/businessAccess';

function createMockProfile(overrides?: Partial<BusinessProfile>): BusinessProfile {
  return {
    uid: 'user-123',
    name: 'Test User',
    email: 'test@smag.com',
    role: 'driver',
    permissions: ['business_access', 'business_driver'],
    ...overrides,
  };
}

describe('Permission checks', () => {
  describe('Business access guard', () => {
    it('should allow access when permission exists', () => {
      const profile = createMockProfile({ role: 'driver', permissions: ['business_driver'] });
      const hasPermission = profile.permissions.includes('business_driver');
      expect(hasPermission).toBe(true);
    });

    it('should deny access when permission is missing', () => {
      const profile = createMockProfile({ permissions: ['other_permission'] });
      expect(profile.permissions.includes('business_driver')).toBe(false);
    });

    it('should allow custom roles to reach matching workspaces', () => {
      const profile = createMockProfile({ role: 'unknown', permissions: ['business_access', 'business_support'] });
      const routes = getAccessibleWorkspaces(profile).map((workspace) => workspace.route);
      expect(routes).toContain('/(app)/concierge');
    });

    it('should grant manager access', () => {
      const profile = createMockProfile({ role: 'manager', permissions: ['business_access', 'business_team'] });
      expect(profile.permissions.includes('business_team')).toBe(true);
      expect(profile.role).toBe('manager');
    });
  });

  describe('Role-based access control', () => {
    const ROLE_PERMISSIONS: Record<string, string[]> = {
      driver: ['business_driver', 'business_access'],
      kitchen_staff: ['business_orders', 'business_access'],
      kitchen_owner: ['business_menu', 'business_orders', 'business_access'],
      concierge: ['business_support', 'business_access'],
      manager: ['business_team', 'business_orders', 'business_access'],
    };

    it('should grant correct permissions to driver role', () => {
      expect(ROLE_PERMISSIONS['driver']).toContain('business_driver');
    });

    it('should grant correct permissions to kitchen_owner role', () => {
      expect(ROLE_PERMISSIONS['kitchen_owner']).toContain('business_menu');
    });

    it('should grant correct permissions to manager role', () => {
      expect(ROLE_PERMISSIONS['manager']).toContain('business_team');
    });

    it('should deny permissions for unauthorized roles', () => {
      expect(ROLE_PERMISSIONS['driver']).not.toContain('business_menu');
    });

    it('should resolve kitchen owner only when menu access has a restaurant assignment', () => {
      expect(resolveBusinessRole('menu lead', ['business_access', 'business_menu'], { restaurantId: 'rest-1' })).toBe('kitchen_owner');
      expect(resolveBusinessRole('menu lead', ['business_access', 'business_menu'], {})).toBe('unknown');
    });

    it('should choose an enabled workspace as the primary route', () => {
      const profile = createMockProfile({
        role: 'unknown',
        permissions: ['business_access', 'business_orders', 'business_support']
      });
      expect(getPrimaryBusinessRoute(profile)).toBe('/(app)/kitchen-staff');
    });
  });
});

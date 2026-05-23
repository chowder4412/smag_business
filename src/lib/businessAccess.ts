export type BusinessRole =
  | "driver"
  | "kitchen_staff"
  | "kitchen_owner"
  | "concierge"
  | "manager"
  | "unknown";

export type BusinessWorkspaceId =
  | "driver"
  | "kitchen_orders"
  | "kitchen_menu"
  | "support"
  | "team";

export type BusinessWorkspace = {
  id: BusinessWorkspaceId;
  label: string;
  route: string;
  icon: string;
  color: string;
  permission: string;
  description: string;
  requiresRestaurant?: boolean;
};

export type BusinessAccessProfile = {
  role: BusinessRole;
  permissions: string[];
  restaurantId?: string;
};

export type BusinessWorkspaceAccess = BusinessWorkspace & {
  enabled: boolean;
  blockedReason?: string;
};

export const BUSINESS_WORKSPACES: BusinessWorkspace[] = [
  {
    id: "driver",
    label: "Driver Dashboard",
    route: "/(app)/driver",
    icon: "delivery-dining",
    color: "#ff7941",
    permission: "business_driver",
    description: "Pickup and complete deliveries."
  },
  {
    id: "kitchen_orders",
    label: "Kitchen Orders",
    route: "/(app)/kitchen-staff",
    icon: "restaurant",
    color: "#f8a91f",
    permission: "business_orders",
    description: "Prepare and release active orders."
  },
  {
    id: "kitchen_menu",
    label: "Restaurant Menu",
    route: "/(app)/kitchen-owner",
    icon: "storefront",
    color: "#4caf50",
    permission: "business_menu",
    description: "Manage restaurant details and menu items.",
    requiresRestaurant: true
  },
  {
    id: "support",
    label: "Support Dashboard",
    route: "/(app)/concierge",
    icon: "support-agent",
    color: "#2196f3",
    permission: "business_support",
    description: "Respond to live customer conversations."
  },
  {
    id: "team",
    label: "Manager Dashboard",
    route: "/(app)/manager",
    icon: "manage-accounts",
    color: "#9c27b0",
    permission: "business_team",
    description: "Monitor staff and high-level operations."
  }
];

export function hasBusinessPermission(permissions: string[] | undefined, permission: string): boolean {
  return Array.isArray(permissions) && permissions.includes(permission);
}

export function resolveBusinessRole(
  roleName: string,
  permissions: string[],
  options?: { restaurantId?: string | null }
): BusinessRole {
  const normalizedRole = roleName.toLowerCase();
  const restaurantId = options?.restaurantId?.trim();

  if (hasBusinessPermission(permissions, "business_driver") || /(driver|delivery)/.test(normalizedRole)) {
    return "driver";
  }
  if (restaurantId && hasBusinessPermission(permissions, "business_menu")) {
    return "kitchen_owner";
  }
  if (hasBusinessPermission(permissions, "business_support") || /(concierge|support)/.test(normalizedRole)) {
    return "concierge";
  }
  if (hasBusinessPermission(permissions, "business_team") || /manager/.test(normalizedRole)) {
    return "manager";
  }
  if (
    hasBusinessPermission(permissions, "business_orders")
    || /^kitchen[ -]?staff$/.test(normalizedRole)
  ) {
    return "kitchen_staff";
  }
  return "unknown";
}

export function getAccessibleWorkspaces(profile: BusinessAccessProfile | null): BusinessWorkspaceAccess[] {
  if (!profile) return [];
  return BUSINESS_WORKSPACES
    .filter((workspace) => hasBusinessPermission(profile.permissions, workspace.permission))
    .map((workspace) => {
      const enabled = !workspace.requiresRestaurant || Boolean(profile.restaurantId);
      return {
        ...workspace,
        enabled,
        blockedReason: enabled ? undefined : "This workspace needs a restaurant assignment."
      };
    });
}

export function getPrimaryBusinessRoute(profile: BusinessAccessProfile | null): string {
  if (!profile) return "/(app)/home";

  const preferredRoutes: Partial<Record<BusinessRole, string>> = {
    driver: "/(app)/driver",
    kitchen_staff: "/(app)/kitchen-staff",
    kitchen_owner: "/(app)/kitchen-owner",
    concierge: "/(app)/concierge",
    manager: "/(app)/manager"
  };

  const preferredRoute = preferredRoutes[profile.role];
  if (preferredRoute) {
    const matchingWorkspace = getAccessibleWorkspaces(profile).find((workspace) => workspace.route === preferredRoute && workspace.enabled);
    if (matchingWorkspace) return matchingWorkspace.route;
  }

  return getAccessibleWorkspaces(profile).find((workspace) => workspace.enabled)?.route ?? "/(app)/home";
}

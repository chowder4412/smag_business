import { doc, getDoc, onSnapshot } from "firebase/firestore";
import { useCallback, useEffect, useState } from "react";
import { db, getCurrentUser } from "./firebase";
import { hasBusinessPermission as hasPermission, resolveBusinessRole, type BusinessRole } from "./businessAccess";

export type BusinessProfile = {
  uid: string;
  name: string;
  email: string;
  role: BusinessRole;
  permissions: string[];
  restaurantId?: string;
  restaurantName?: string;
  roleId?: string;
};

export function useBusinessProfile(): { profile: BusinessProfile | null; loading: boolean; error: string | null; retry: () => void } {
  const [profile, setProfile] = useState<BusinessProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState(0);

  const retry = useCallback(() => {
    setError(null);
    setLoading(true);
    setRetryCount((count) => count + 1);
  }, []);

  useEffect(() => {
    const user = getCurrentUser();
    if (!user) {
      setLoading(false);
      return;
    }

    let active = true;
    const unsubs: Array<() => void> = [];

    const applyEmployeeAccess = (
      empData: Record<string, unknown>,
      roleData?: Record<string, unknown> | null
    ) => {
      if (!active) return;

      if (String(empData.status ?? "active") !== "active") {
        setProfile(null);
        setError("Your business app access has been suspended. Contact your admin.");
        setLoading(false);
        return;
      }

      const roleId = String(empData.roleId ?? "");
      const restaurantId = String(empData.restaurantId ?? "") || undefined;
      const restaurantName = String(empData.restaurantName ?? "") || undefined;
      const roleName = String(roleData?.name ?? "").toLowerCase();
      const permissions = Array.isArray(roleData?.permissions) ? roleData.permissions.map(String) : [];

      if (!hasPermission(permissions, "business_access")) {
        setProfile(null);
        setError("Your role is not assigned to the business app. Contact your admin.");
        setLoading(false);
        return;
      }

      setError(null);
      setProfile({
        uid: user.uid,
        name: String(empData.name ?? user.email ?? ""),
        email: String(empData.email ?? user.email ?? ""),
        role: resolveBusinessRole(roleName, permissions, { restaurantId }),
        permissions,
        restaurantId,
        restaurantName,
        roleId
      });
      setLoading(false);
    };

    void (async () => {
      try {
        const kitchenOwnerRef = doc(db, "kitchen_owners", user.uid);
        const kitchenOwnerSnap = await getDoc(kitchenOwnerRef);
        if (kitchenOwnerSnap.exists() && active) {
          const applyKitchenOwnerAccess = (data: Record<string, unknown>) => {
            if (!active) return;
            const status = String(data.status ?? "active").toLowerCase();
            if (status !== "active" && status !== "approved") {
              setProfile(null);
              setError("Your kitchen owner access has been suspended. Contact your admin.");
              setLoading(false);
              return;
            }
            setError(null);
            setProfile({
              uid: user.uid,
              name: String(data.name ?? user.email ?? ""),
              email: String(data.email ?? user.email ?? ""),
              role: "kitchen_owner",
              permissions: ["business_access", "business_orders", "business_menu"],
              restaurantId: String(data.restaurantId ?? "") || undefined,
              restaurantName: String(data.restaurantName ?? "") || undefined
            });
            setLoading(false);
          };

          applyKitchenOwnerAccess(kitchenOwnerSnap.data());
          unsubs.push(onSnapshot(kitchenOwnerRef, (snap) => {
            if (!active) return;
            if (!snap.exists()) {
              setProfile(null);
              setError("Your kitchen owner profile could not be found. Contact your admin.");
              setLoading(false);
              return;
            }
            applyKitchenOwnerAccess(snap.data());
          }, (err) => {
            if (!active) return;
            setError((err as Error).message ?? "Failed to load your kitchen owner profile.");
            setLoading(false);
          }));
          return;
        }

        let employeeDoc = await getDoc(doc(db, "employees", user.uid));
        if (!employeeDoc.exists()) {
          const { collection, getDocs, query, where } = await import("firebase/firestore");
          const employeeMatches = await getDocs(query(collection(db, "employees"), where("uid", "==", user.uid)));
          employeeDoc = employeeMatches.docs[0] ?? employeeDoc;
        }

        if (employeeDoc.exists() && active) {
          const employeeRef = doc(db, "employees", employeeDoc.id);
          let latestEmployeeData = employeeDoc.data();
          let latestRoleId = "";
          let roleUnsub: (() => void) | null = null;

          const bindRoleListener = (roleId: string) => {
            if (roleId === latestRoleId) return;
            roleUnsub?.();
            latestRoleId = roleId;

            if (!roleId) {
              applyEmployeeAccess(latestEmployeeData);
              roleUnsub = null;
              return;
            }

            roleUnsub = onSnapshot(doc(db, "roles", roleId), (roleSnap) => {
              applyEmployeeAccess(latestEmployeeData, roleSnap.exists() ? roleSnap.data() : null);
            }, (err) => {
              if (!active) return;
              setError((err as Error).message ?? "Failed to load your role.");
              setLoading(false);
            });
          };

          bindRoleListener(String(latestEmployeeData.roleId ?? ""));

          unsubs.push(onSnapshot(employeeRef, (snap) => {
            if (!snap.exists() || !active) {
              setProfile(null);
              setError("Your employee record could not be found. Contact your admin.");
              setLoading(false);
              return;
            }

            latestEmployeeData = snap.data();
            bindRoleListener(String(latestEmployeeData.roleId ?? ""));
            if (!String(latestEmployeeData.roleId ?? "")) {
              applyEmployeeAccess(latestEmployeeData);
            }
          }, (err) => {
            if (!active) return;
            setError((err as Error).message ?? "Failed to load your employee access.");
            setLoading(false);
          }));
          unsubs.push(() => roleUnsub?.());
          return;
        }

        if (active) {
          let pending = false;
          let rejected = false;
          try {
            const driverAppSnap = await getDoc(doc(db, "driver_applications", user.uid));
            if (driverAppSnap.exists()) {
              const status = String(driverAppSnap.data()?.status ?? "").toLowerCase();
              if (status === "pending") pending = true;
              else if (status === "rejected") rejected = true;
            } else {
              const kitchenAppSnap = await getDoc(doc(db, "kitchen_applications", user.uid));
              if (kitchenAppSnap.exists()) {
                const status = String(kitchenAppSnap.data()?.status ?? "").toLowerCase();
                if (status === "pending") pending = true;
                else if (status === "rejected") rejected = true;
              }
            }
          } catch {
            // Non-blocking fallback
          }

          if (pending) {
            setError("Your account application is currently pending admin approval. You will receive access once approved by our team.");
          } else if (rejected) {
            setError("Your application was not approved. Please contact support for more information.");
          } else {
            setError("Your account is not linked to any employee or kitchen profile. Contact your admin.");
          }
          setLoading(false);
        }
      } catch (err: unknown) {
        if (active) {
          setError((err as Error).message ?? "Failed to load profile.");
          setLoading(false);
        }
      }
    })();

    return () => {
      active = false;
      unsubs.forEach((unsub) => unsub());
    };
  }, [retryCount]);

  return { profile, loading, error, retry };
}

export function hasBusinessPermission(profile: BusinessProfile | null, permission: string): boolean {
  return Boolean(profile && hasPermission(profile.permissions, permission));
}

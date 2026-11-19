import { Stack, useRouter, useSegments } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, AppState, View } from "react-native";
import * as Linking from "expo-linking";
import NetInfo from "@react-native-community/netinfo";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { subscribeAuthState, auth } from "@/lib/firebase";
import { registerForPushNotifications, addNotificationListener } from "@/lib/notifications";
import { useBusinessStore } from "@/lib/store";
import { getDoc, doc } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { NetworkBanner } from "@/components/NetworkBanner";
import { SmagBusinessSplash } from "@/components/SmagBusinessSplash";
import { initializeSentry, setSentryUser, clearSentryUser, addBreadcrumb } from "@/lib/sentry";
import { getPrimaryBusinessRoute, resolveBusinessRole } from "@/lib/businessAccess";

export default function RootLayout() {
  const router = useRouter() as { replace: (href: string) => void; push: (href: string) => void };
  const segments = useSegments();
  const [authReady, setAuthReady] = useState(false);
  const [isSignedIn, setIsSignedIn] = useState(false);
  const [isOnline, setIsOnline] = useState(true);
  const cachedRouteRef = useRef<string | null>(null);

  const clearSessionState = useBusinessStore((s) => s.clearSessionState);
  const flushPendingUpdates = useBusinessStore((s) => s.flushPendingUpdates);

  // Initialize Sentry for error tracking
  useEffect(() => {
    initializeSentry();
    addBreadcrumb('App initialized', 'app-lifecycle');
  }, []);

  // Internet connectivity — show banner + flush queue on reconnect
  useEffect(() => {
    const unsub = NetInfo.addEventListener((state) => {
      const online = Boolean(state.isConnected && state.isInternetReachable !== false);
      setIsOnline(online);
      if (online) void flushPendingUpdates();
    });
    return () => unsub();
  }, [flushPendingUpdates]);

  // Session token expiry — re-auth on app foreground
  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state !== "active") return;
      auth.currentUser?.getIdToken(true).catch(() => {
        // Token refresh failed — force sign out
        void auth.signOut();
      });
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    return subscribeAuthState((user) => {
      setIsSignedIn(!!user);
      setAuthReady(true);
      if (user) {
        setSentryUser(user.uid);
        addBreadcrumb('User signed in', 'auth', 'info');
        void registerForPushNotifications();
      } else {
        clearSentryUser();
        addBreadcrumb('User signed out', 'auth', 'info');
        cachedRouteRef.current = null;
        clearSessionState();
      }
    });
  }, [clearSessionState]);

  useEffect(() => {
    return addNotificationListener(
      () => { }, // foreground — handled by setNotificationHandler
      (response) => {
        const data = response.notification.request.content.data as Record<string, string>;
        if (!data?.orderId) return;
        const target = cachedRouteRef.current ?? "/(app)/home";
        router.replace(target as never);
      }
    );
  }, [router]);

  // Cache the user's role so notification taps can route correctly without re-fetching
  useEffect(() => {
    if (!isSignedIn) return;
    void (async () => {
      try {
        const uid = auth.currentUser?.uid;
        if (!uid) return;
        // Try kitchen_owner first
        const koSnap = await getDoc(doc(db, "kitchen_owners", uid));
        if (koSnap.exists()) {
          const restaurantId = String(koSnap.data().restaurantId ?? "") || undefined;
          cachedRouteRef.current = getPrimaryBusinessRoute({
            role: "kitchen_owner",
            permissions: ["business_access", "business_orders", "business_menu"],
            restaurantId
          });
          return;
        }
        // Try employee
        let empSnap = await getDoc(doc(db, "employees", uid));
        if (!empSnap.exists()) {
          const { collection, getDocs, query, where } = await import("firebase/firestore");
          const matches = await getDocs(query(collection(db, "employees"), where("uid", "==", uid)));
          empSnap = matches.docs[0] ?? empSnap;
        }
        if (empSnap.exists()) {
          const roleId = String(empSnap.data().roleId ?? "");
          if (roleId) {
            const roleSnap = await getDoc(doc(db, "roles", roleId));
            if (roleSnap.exists()) {
              const perms: string[] = Array.isArray(roleSnap.data().permissions) ? roleSnap.data().permissions : [];
              const restaurantId = String(empSnap.data().restaurantId ?? "") || undefined;
              const roleName = String(roleSnap.data().name ?? "");
              const role = resolveBusinessRole(roleName, perms, { restaurantId });
              cachedRouteRef.current = getPrimaryBusinessRoute({ role, permissions: perms, restaurantId });
            }
          }
        }
      } catch { /* non-fatal */ }
    })();
  }, [isSignedIn]);

  // Handle deep links — setup email links to smag-business://setup?oobCode=...
  useEffect(() => {
    void Linking.getInitialURL().then((url) => { if (url) handleDeepLink(url); });
    const sub = Linking.addEventListener("url", ({ url }) => handleDeepLink(url));
    return () => sub.remove();
  }, []);

  function handleDeepLink(url: string) {
    const parsed = Linking.parse(url);
    if (parsed.path === "setup" || parsed.hostname === "setup") {
      const oobCode = typeof parsed.queryParams?.oobCode === "string" ? parsed.queryParams.oobCode.trim() : "";
      if (!oobCode) return;
      const navigateToSetup = () => {
        router.replace(`/(auth)/setup?oobCode=${encodeURIComponent(oobCode)}` as never);
      };
      // Sign out any existing session before processing an account setup invite link
      if (auth.currentUser) {
        void auth.signOut().finally(navigateToSetup);
      } else {
        navigateToSetup();
      }
    }
  }

  useEffect(() => {
    if (!authReady) return;
    const segList = segments as string[];
    const inAuth = segList[0] === "(auth)";
    const onIndex = !segList[0] || segList[0] === "index";
    if (onIndex) return;
    if (!isSignedIn && !inAuth) router.replace("/(auth)/login");
    if (isSignedIn && inAuth) router.replace("/(app)/home");
  }, [authReady, isSignedIn, segments, router]);

  if (!authReady) {
    return (
      <SafeAreaProvider>
        <SmagBusinessSplash disableAutoDismiss={true} />
      </SafeAreaProvider>
    );
  }

  return (
    <SafeAreaProvider>
      <StatusBar style="light" />
      <NetworkBanner isOnline={isOnline} />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: "#1a0d06" }, animation: "slide_from_right" }} />
    </SafeAreaProvider>
  );
}

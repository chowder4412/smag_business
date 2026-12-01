/**
 * Security & VAPT Regression Test Suite for Smag Business
 * Verifies remediations for VAPT-01 through VAPT-13.
 */

import * as fs from "fs";
import * as path from "path";
import { jest } from "@jest/globals";

const ROOT = path.resolve(__dirname, "..");

jest.mock("@/lib/firebase", () => ({
  db: { __mockDb: true },
  functions: { __mockFunctions: true },
  auth: { currentUser: null },
}));

jest.mock("firebase/firestore", () => ({
  collection: jest.fn((_db: unknown, col: string) => ({ col })),
  where: jest.fn((field: string, op: string, value: unknown) => ({ field, op, value })),
  query: jest.fn((base: unknown, ...rest: unknown[]) => ({ base, rest })),
  onSnapshot: jest.fn(() => jest.fn()),
}));

const mockCallableFn = jest.fn<() => Promise<{ data: { ok: boolean } }>>();

jest.mock("firebase/functions", () => ({
  httpsCallable: jest.fn(() => mockCallableFn),
}));

import { useBusinessStore } from "@/lib/store";
import { ConnectionPool } from "@/lib/performance";

describe("VAPT Security Regressions (smag_business)", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useBusinessStore.getState().clearSessionState();
  });

  it("VAPT-01: docs/firestore.rules contains zero unauthenticated request.auth == null write rules", () => {
    const rules = fs.readFileSync(path.join(ROOT, "docs", "firestore.rules"), "utf8");
    expect(rules).not.toMatch(/allow\s+(write|create|update|delete)\s*:[^;]*request\.auth\s*==\s*null/);
    expect(rules).not.toContain("assignedDriverId");
    expect(rules).toContain("assignedDriverUid");
  });

  it("VAPT-02 & VAPT-04: login.tsx enforces rate limiting, safe non-enumerating errors, and maxLength bounds", () => {
    const loginSrc = fs.readFileSync(path.join(ROOT, "app", "(auth)", "login.tsx"), "utf8");
    const kitchenRegSrc = fs.readFileSync(path.join(ROOT, "src", "components", "KitchenRegistrationModal.tsx"), "utf8");
    expect(loginSrc).toContain("MAX_LOGIN_ATTEMPTS");
    expect(loginSrc).toContain("APPLICATION_COOLDOWN_MS");
    expect(loginSrc).toContain("Invalid email or password.");
    expect(loginSrc).toContain("maxLength={120}");
    expect(kitchenRegSrc).toContain("maxLength={500}");
    expect(loginSrc).not.toContain("setError((err as Error).message");
  });

  it("VAPT-03, VAPT-05 & VAPT-13: firebase.ts configures AsyncStorage persistence, guards web-only App Check, and reads dynamic version", () => {
    const firebaseSrc = fs.readFileSync(path.join(ROOT, "src", "lib", "firebase.ts"), "utf8");
    const envExample = fs.readFileSync(path.join(ROOT, ".env.example"), "utf8");
    expect(firebaseSrc).toContain("getReactNativePersistence");
    expect(firebaseSrc).toContain("AsyncStorage");
    expect(firebaseSrc).toContain('Platform.OS === "web"');
    expect(firebaseSrc).not.toContain("EXPO_PUBLIC_APPCHECK_DEBUG_TOKEN");
    expect(firebaseSrc).toContain("Constants.expoConfig?.version");
    expect(envExample).not.toContain("any-random-string");
  });

  it("VAPT-06: clearSessionState wipes profile and pendingUpdates on sign-out, and flushPendingUpdates drops permanent errors immediately", async () => {
    useBusinessStore.getState().setProfile({
      uid: "driver-1",
      name: "Driver A",
      email: "a@smag.com",
      role: "driver",
      permissions: ["business_access", "business_driver"],
    });
    useBusinessStore.getState().addPendingUpdate({ orderId: "ord-perm", status: "delivered" });
    expect(useBusinessStore.getState().pendingUpdates).toHaveLength(1);

    // Permanent permission-denied error must be dropped on first attempt (no retry loop)
    mockCallableFn.mockRejectedValueOnce({ code: "functions/permission-denied", message: "Denied" });
    await useBusinessStore.getState().flushPendingUpdates();
    expect(useBusinessStore.getState().pendingUpdates).toHaveLength(0);

    // Transient network error increments retries, then clearSessionState wipes all session state
    useBusinessStore.getState().addPendingUpdate({ orderId: "ord-net", status: "on_delivery" });
    mockCallableFn.mockRejectedValueOnce({ code: "functions/unavailable", message: "Offline" });
    await useBusinessStore.getState().flushPendingUpdates();
    expect(useBusinessStore.getState().pendingUpdates).toHaveLength(1);
    expect(useBusinessStore.getState().pendingUpdates[0].retries).toBe(1);

    useBusinessStore.getState().clearSessionState();
    expect(useBusinessStore.getState().pendingUpdates).toHaveLength(0);
    expect(useBusinessStore.getState().profile).toBeNull();
  });

  it("VAPT-07: setup.tsx verifies oobCode on mount, ignores untrusted email query param, and enforces strong passwords", () => {
    const setupSrc = fs.readFileSync(path.join(ROOT, "app", "(auth)", "setup.tsx"), "utf8");
    const layoutSrc = fs.readFileSync(path.join(ROOT, "app", "_layout.tsx"), "utf8");
    expect(setupSrc).toContain("verifyPasswordResetCode(auth, oobCode)");
    expect(setupSrc).not.toContain("emailParam");
    expect(setupSrc).toContain("validateBusinessPassword");
    expect(setupSrc).toContain("password.length < 10");
    expect(layoutSrc).toContain("auth.signOut().finally(navigateToSetup)");
  });

  it("VAPT-08: kitchen-owner.tsx and kitchen-profile.tsx validate prices, fees, https image URLs, and coordinate bounds", () => {
    const ownerSrc = fs.readFileSync(path.join(ROOT, "app", "(app)", "kitchen-owner.tsx"), "utf8");
    const profileSrc = fs.readFileSync(path.join(ROOT, "app", "(app)", "kitchen-profile.tsx"), "utf8");
    expect(ownerSrc).toContain("!Number.isFinite(parsedPrice) || parsedPrice <= 0");
    expect(profileSrc).toContain("/^https:\\/\\/.+/i");
    expect(profileSrc).toContain("latitude < -90 || latitude > 90");
    expect(profileSrc).toContain("deliveryFee < 0");
  });

  it("VAPT-09: driver-map.tsx and driver.tsx guard GPS ownership, async unmount leaks, and duplicate intervals", () => {
    const mapSrc = fs.readFileSync(path.join(ROOT, "app", "(app)", "driver-map.tsx"), "utf8");
    const driverSrc = fs.readFileSync(path.join(ROOT, "app", "(app)", "driver.tsx"), "utf8");
    expect(mapSrc).toContain("order?.assignedDriverUid === currentUid");
    expect(mapSrc).toContain('order?.status === "on_delivery"');
    expect(mapSrc).toMatch(/if\s*\(!active\)\s*\{\s*sub\.remove\(\);/);
    expect(driverSrc).toContain('pathname.includes("driver-map")');
    expect(driverSrc).toContain("if (!trackingOrderId || isMapOpen)");
  });

  it("VAPT-10: useBusinessProfile.ts revokes kitchen owner access on suspension or deletion", () => {
    const profileHookSrc = fs.readFileSync(path.join(ROOT, "src", "lib", "useBusinessProfile.ts"), "utf8");
    expect(profileHookSrc).toContain("Your kitchen owner access has been suspended.");
    expect(profileHookSrc).toContain("Your kitchen owner profile could not be found.");
  });

  it("VAPT-11 & VAPT-12: google-play-key.json is gitignored, scratch PII script removed, Sentry scrubs PII", () => {
    const gitignore = fs.readFileSync(path.join(ROOT, ".gitignore"), "utf8");
    const sentrySrc = fs.readFileSync(path.join(ROOT, "src", "lib", "sentry.ts"), "utf8");
    expect(gitignore).toContain("google-play-key.json");
    expect(fs.existsSync(path.join(ROOT, "scratch", "check_records.js"))).toBe(false);
    expect(sentrySrc).toContain("sendDefaultPii: false");
    expect(sentrySrc).toContain("SENSITIVE_KEY_PATTERN");
  });

  it("VAPT-13: ConnectionPool enforces concurrency without busy-wait polling", async () => {
    const pool = new ConnectionPool();
    let active = 0;
    let maxObserved = 0;

    const tasks = Array.from({ length: 10 }, () =>
      pool.execute(async () => {
        active++;
        maxObserved = Math.max(maxObserved, active);
        await new Promise((r) => setTimeout(r, 5));
        active--;
        return true;
      })
    );

    const results = await Promise.all(tasks);
    expect(results).toHaveLength(10);
    expect(maxObserved).toBeLessThanOrEqual(5);
  });
});

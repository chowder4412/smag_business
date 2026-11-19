/**
 * Cross-App End-to-End (E2E) Alignment Test Suite
 * Verifies real production code across:
 *   1. smag_business/src/lib/store.ts (driver & kitchen owner order subscriptions + FIFO sorting)
 *   2. smag/functions/lib/index.js (compiled updateOrderStatus lifecycle + customer & staff push notifications)
 *   3. smag_business/app/(app)/kitchen-staff.tsx ("smag_kitchen" inclusion + Firestore Timestamp FIFO)
 *   4. smag_business/app/(app)/concierge.tsx <-> smag/src/screens/native/SmagVipSupportChatNative.tsx
 *   5. smag/src/screens/native/SmagTrackOrderNative.tsx & smag/src/components/AppImage.tsx
 */

import * as fs from "fs";
import * as path from "path";
import { jest } from "@jest/globals";

// ─── Shared in-memory Firestore mock for smag_business client SDK ────────────
type WhereClause = { field: string; op: string; value: unknown };
type QueryObj = { col: string; wheres: WhereClause[] };
type SnapshotCb = (snap: { docs: Array<{ id: string; data: () => Record<string, unknown> }> }) => void;

const capturedQueries: QueryObj[] = [];
const snapshotListeners: Array<{ query: QueryObj; cb: SnapshotCb }> = [];

jest.mock("@/lib/firebase", () => ({
  db: { __mockDb: true },
  functions: { __mockFunctions: true },
  auth: { currentUser: null },
}));

jest.mock("firebase/firestore", () => ({
  collection: jest.fn((_db: unknown, col: string) => ({ col, wheres: [] })),
  where: jest.fn((field: string, op: string, value: unknown) => ({ field, op, value })),
  query: jest.fn((base: { col: string }, ...wheres: WhereClause[]) => {
    const q = { col: base.col, wheres };
    capturedQueries.push(q);
    return q;
  }),
  onSnapshot: jest.fn((q: QueryObj, cb: SnapshotCb) => {
    snapshotListeners.push({ query: q, cb });
    return jest.fn();
  }),
}));

jest.mock("firebase/functions", () => ({
  httpsCallable: jest.fn(() => jest.fn(async () => ({ data: { ok: true } }))),
}));

import { useBusinessStore } from "@/lib/store";

// ─── Part 1: Real useBusinessStore E2E tests ─────────────────────────────────
describe("E2E Alignment 1: Driver Available Queue & FIFO Sorting (smag_business/src/lib/store.ts)", () => {
  beforeEach(() => {
    capturedQueries.length = 0;
    snapshotListeners.length = 0;
    useBusinessStore.getState().stopOrderSubscriptions();
  });

  it("queries on_delivery without brittle assignedDriverUid=='' and captures '', null, and omitted driver fields in FIFO order", () => {
    useBusinessStore.getState().startOrderSubscriptions("driver-uid-1");

    // Verify the available orders query ONLY filters by status == "on_delivery"
    const availQuery = capturedQueries.find((q) =>
      q.wheres.some((w) => w.field === "status" && w.op === "==" && w.value === "on_delivery")
    );
    expect(availQuery).toBeDefined();
    expect(availQuery?.wheres.some((w) => w.field === "assignedDriverUid")).toBe(false);

    // Feed live Firestore snapshot with mixed assignedDriverUid variants & Firestore Timestamps
    const availListener = snapshotListeners.find((l) => l.query === availQuery);
    expect(availListener).toBeDefined();

    availListener!.cb({
      docs: [
        {
          id: "ord-newest",
          data: () => ({
            restaurantId: "smag_kitchen",
            restaurantName: "Smag Kitchen",
            deliveryAddress: "12 Lekki Phase 1",
            total: 9500,
            status: "on_delivery",
            items: [{ name: "Jollof Combo", quantity: 1 }],
            userId: "cust-1",
            assignedDriverUid: "", // created by createVerifiedOrder
            createdAt: { toMillis: () => 3000 },
          }),
        },
        {
          id: "ord-assigned-other",
          data: () => ({
            restaurantId: "smag_kitchen",
            restaurantName: "Smag Kitchen",
            deliveryAddress: "55 VI",
            total: 7000,
            status: "on_delivery",
            items: [{ name: "Suya", quantity: 2 }],
            userId: "cust-2",
            assignedDriverUid: "driver-uid-999", // already claimed
            createdAt: { seconds: 1, nanoseconds: 0 },
          }),
        },
        {
          id: "ord-oldest-null",
          data: () => ({
            restaurantId: "lartiste",
            restaurantName: "L'Artiste",
            deliveryAddress: "8 Ikoyi",
            total: 15000,
            status: "on_delivery",
            items: [{ name: "Pasta", quantity: 1 }],
            userId: "cust-3",
            assignedDriverUid: null, // null variant
            createdAt: { seconds: 1, nanoseconds: 0 }, // 1000 ms
          }),
        },
        {
          id: "ord-middle-omitted",
          data: () => ({
            restaurantId: "ext-rest-1",
            restaurantName: "Partner Grill",
            deliveryAddress: "22 Yaba",
            total: 6200,
            status: "on_delivery",
            items: [{ name: "Shawarma", quantity: 1 }],
            userId: "cust-4",
            // assignedDriverUid omitted completely
            createdAt: { toMillis: () => 2000 },
          }),
        },
      ],
    });

    const { availableOrders } = useBusinessStore.getState();
    // Must contain all 3 unassigned orders ("" / null / omitted) and exclude claimed order
    expect(availableOrders.map((o) => o.id)).toEqual([
      "ord-oldest-null",
      "ord-middle-omitted",
      "ord-newest",
    ]);
  });

  it("sorts assignedOrders chronologically (FIFO) using Firestore Timestamp", () => {
    useBusinessStore.getState().startOrderSubscriptions("", "ext-rest-1");
    const assignedListener = snapshotListeners[0];
    expect(assignedListener).toBeDefined();

    assignedListener.cb({
      docs: [
        {
          id: "ord-late",
          data: () => ({
            restaurantId: "ext-rest-1",
            restaurantName: "Partner Grill",
            deliveryAddress: "A",
            total: 4000,
            status: "confirmed",
            items: [],
            userId: "u1",
            createdAt: { seconds: 500 },
          }),
        },
        {
          id: "ord-early",
          data: () => ({
            restaurantId: "ext-rest-1",
            restaurantName: "Partner Grill",
            deliveryAddress: "B",
            total: 4000,
            status: "preparing",
            items: [],
            userId: "u2",
            createdAt: { seconds: 100 },
          }),
        },
      ],
    });

    expect(useBusinessStore.getState().assignedOrders.map((o) => o.id)).toEqual([
      "ord-early",
      "ord-late",
    ]);
  });
});

// ─── Part 2: Real Compiled Cloud Function updateOrderStatus E2E Lifecycle ────
describe("E2E Alignment 2: Compiled Cloud Function Order Lifecycle & Customer Push (smag/functions/lib/index.js)", () => {
  const smagFunctionsPath = path.resolve(__dirname, "..", "..", "smag", "functions", "lib", "index.js");

  it("executes full smag -> kitchen -> driver -> customer push lifecycle and prunes dead customer tokens", async () => {
    expect(fs.existsSync(smagFunctionsPath)).toBe(true);

    // In-memory Firestore backing store for firebase-admin
    const collections: Record<string, Record<string, Record<string, unknown>>> = {
      orders: {
        "order-e2e-001": {
          userId: "customer-uid-1",
          restaurantId: "smag_kitchen",
          restaurantName: "Smag Kitchen",
          status: "confirmed",
          assignedDriverUid: "",
          total: 12500,
        },
      },
      users: {
        "customer-uid-1": {
          name: "Ada Customer",
          expoPushToken: "ExponentPushToken[customer-token-valid]",
        },
      },
      admin_users: {},
      kitchen_owners: {},
      external_restaurants: {},
      roles: {
        "role-kitchen": { name: "Kitchen Staff", permissions: ["business_orders"] },
        "role-driver": { name: "Driver", permissions: ["business_driver"] },
      },
      employees: {
        "emp-kitchen-1": {
          uid: "kitchen-uid-1",
          roleId: "role-kitchen",
          status: "active",
          pushToken: "ExponentPushToken[kitchen-token-1]",
        },
        "emp-driver-1": {
          uid: "driver-uid-1",
          roleId: "role-driver",
          status: "active",
          pushToken: "ExponentPushToken[driver-token-1]",
        },
      },
      notifications: {},
    };

    const DELETE_SENTINEL = { __deleteField: true };
    const SERVER_TS_SENTINEL = { __serverTs: true };
    const sentPushPayloads: Array<Array<{ to: string; title: string; body: string; data?: Record<string, unknown> }>> = [];
    let simulateDeadCustomerToken = false;

    const makeDocRef = (colName: string, docId: string) => ({
      id: docId,
      get: async () => {
        const data = collections[colName]?.[docId];
        return {
          exists: Boolean(data),
          id: docId,
          ref: makeDocRef(colName, docId),
          data: () => (data ? { ...data } : undefined),
        };
      },
      update: async (patch: Record<string, unknown>) => {
        collections[colName] = collections[colName] || {};
        const cur = collections[colName][docId] || {};
        for (const [k, v] of Object.entries(patch)) {
          if (v === DELETE_SENTINEL) {
            delete cur[k];
          } else {
            cur[k] = v;
          }
        }
        collections[colName][docId] = cur;
      },
      set: async (data: Record<string, unknown>) => {
        collections[colName] = collections[colName] || {};
        collections[colName][docId] = { ...data };
      },
    });

    const makeQuery = (colName: string, filters: Array<{ field: string; op: string; value: unknown }> = [], lim?: number) => ({
      where(field: string, op: string, value: unknown) {
        return makeQuery(colName, [...filters, { field, op, value }], lim);
      },
      limit(n: number) {
        return makeQuery(colName, filters, n);
      },
      async get() {
        const entries = Object.entries(collections[colName] || {}).filter(([, docData]) =>
          filters.every((f) => (f.op === "==" ? docData[f.field] === f.value : true))
        );
        const sliced = typeof lim === "number" ? entries.slice(0, lim) : entries;
        return {
          empty: sliced.length === 0,
          docs: sliced.map(([id, data]) => ({
            id,
            ref: makeDocRef(colName, id),
            data: () => ({ ...data }),
          })),
        };
      },
    });

    const mockDb = {
      collection: (colName: string) => ({
        doc: (docId: string) => makeDocRef(colName, docId),
        add: async (data: Record<string, unknown>) => {
          collections[colName] = collections[colName] || {};
          const id = `${colName}-${Object.keys(collections[colName]).length + 1}`;
          collections[colName][id] = { ...data };
          return makeDocRef(colName, id);
        },
        where: (field: string, op: string, value: unknown) => makeQuery(colName, [{ field, op, value }]),
        get: () => makeQuery(colName).get(),
      }),
    };

    const mockAxiosPost = jest.fn(async (_url: string, body: Array<{ to: string; title: string; body: string }>) => {
      sentPushPayloads.push(body);
      return {
        data: {
          data: body.map((msg) =>
            simulateDeadCustomerToken && msg.to === "ExponentPushToken[customer-token-valid]"
              ? { status: "error", details: { error: "DeviceNotRegistered" } }
              : { status: "ok" }
          ),
        },
      };
    });

    // Load the real compiled smag/functions/lib/index.js with virtual mocks for Firebase runtime deps
    let updateOrderStatusFn: (req: { auth?: { uid: string }; data: Record<string, unknown> }) => Promise<{ ok: boolean }>;

    jest.isolateModules(() => {
      jest.doMock(
        "firebase-admin",
        () => ({
          initializeApp: jest.fn(),
          firestore: Object.assign(jest.fn(() => mockDb), {
            FieldValue: {
              serverTimestamp: () => SERVER_TS_SENTINEL,
              delete: () => DELETE_SENTINEL,
              increment: (n: number) => n,
            },
            Timestamp: { now: () => ({ toMillis: () => Date.now() }) },
          }),
          auth: jest.fn(() => ({})),
        }),
        { virtual: true }
      );
      jest.doMock(
        "firebase-functions/v2/https",
        () => ({
          onCall: (_optsOrHandler: unknown, maybeHandler?: unknown) =>
            typeof _optsOrHandler === "function" ? _optsOrHandler : maybeHandler,
          onRequest: (_optsOrHandler: unknown, maybeHandler?: unknown) =>
            typeof _optsOrHandler === "function" ? _optsOrHandler : maybeHandler,
          HttpsError: class HttpsError extends Error {
            code: string;
            constructor(code: string, message: string) {
              super(message);
              this.code = code;
            }
          },
        }),
        { virtual: true }
      );
      jest.doMock(
        "firebase-functions/v2/scheduler",
        () => ({ onSchedule: (_s: unknown, h: unknown) => h }),
        { virtual: true }
      );
      jest.doMock(
        "firebase-functions/params",
        () => ({ defineSecret: (name: string) => ({ name, value: () => "" }) }),
        { virtual: true }
      );
      jest.doMock(
        "axios",
        () => ({ default: { post: mockAxiosPost }, post: mockAxiosPost }),
        { virtual: true }
      );

      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const compiledFunctions = require(smagFunctionsPath);
      updateOrderStatusFn = compiledFunctions.updateOrderStatus;
    });

    // 1) Kitchen staff marks smag_kitchen order as "preparing"
    await updateOrderStatusFn!({
      auth: { uid: "kitchen-uid-1" },
      data: { orderId: "order-e2e-001", status: "preparing" },
    });
    expect(collections.orders["order-e2e-001"].status).toBe("preparing");
    expect(sentPushPayloads[sentPushPayloads.length - 1]).toEqual([
      expect.objectContaining({
        to: "ExponentPushToken[customer-token-valid]",
        title: "Order Update",
        body: "The kitchen is now preparing your order.",
      }),
    ]);

    // 2) Kitchen staff marks order "Ready for Pickup" (status: "on_delivery", unassigned)
    sentPushPayloads.length = 0;
    await updateOrderStatusFn!({
      auth: { uid: "kitchen-uid-1" },
      data: { orderId: "order-e2e-001", status: "on_delivery" },
    });
    expect(collections.orders["order-e2e-001"].status).toBe("on_delivery");
    expect(collections.orders["order-e2e-001"].assignedDriverUid).toBe("");
    // Customer receives accurate "awaiting driver pickup" push, NOT premature "on the way"
    expect(sentPushPayloads[0]).toEqual([
      expect.objectContaining({
        to: "ExponentPushToken[customer-token-valid]",
        body: "Your order is ready and awaiting driver pickup.",
      }),
    ]);
    // Active driver receives "Order Ready for Pickup" push
    expect(sentPushPayloads[1]).toEqual([
      expect.objectContaining({
        to: "ExponentPushToken[driver-token-1]",
        title: "Order Ready for Pickup 🚀",
      }),
    ]);

    // 3) Driver self-assigns order -> assignedDriverUid set & customer notified with driver name
    sentPushPayloads.length = 0;
    await updateOrderStatusFn!({
      auth: { uid: "driver-uid-1" },
      data: { orderId: "order-e2e-001", status: "on_delivery", driverName: "Adewale" },
    });
    expect(collections.orders["order-e2e-001"].assignedDriverUid).toBe("driver-uid-1");
    expect(collections.orders["order-e2e-001"].driverName).toBe("Adewale");
    expect(sentPushPayloads[0]).toEqual([
      expect.objectContaining({
        to: "ExponentPushToken[customer-token-valid]",
        body: "Your order is on the way with Adewale.",
      }),
    ]);

    // 4) Driver marks "delivered" while customer token returns DeviceNotRegistered -> token pruned
    sentPushPayloads.length = 0;
    simulateDeadCustomerToken = true;
    await updateOrderStatusFn!({
      auth: { uid: "driver-uid-1" },
      data: { orderId: "order-e2e-001", status: "delivered" },
    });
    expect(collections.orders["order-e2e-001"].status).toBe("delivered");
    expect(sentPushPayloads[0]).toEqual([
      expect.objectContaining({
        to: "ExponentPushToken[customer-token-valid]",
        title: "Order Delivered! 🎉",
        body: "Your order has been delivered. Enjoy your meal!",
      }),
    ]);
    expect(collections.users["customer-uid-1"].expoPushToken).toBeUndefined();
  });
});

// ─── Part 3: Cross-Repo Contract Verification ────────────────────────────────
describe("E2E Alignment 3: Cross-App Source Contract Verification", () => {
  const businessRoot = path.resolve(__dirname, "..");
  const customerRoot = path.resolve(__dirname, "..", "..", "smag");

  it("kitchen-staff.tsx always includes smag_kitchen and sorts by createdAt Timestamp", () => {
    const kitchenStaffSrc = fs.readFileSync(
      path.join(businessRoot, "app", "(app)", "kitchen-staff.tsx"),
      "utf8"
    );
    expect(kitchenStaffSrc).toContain('new Set(["smag_kitchen", ...configuredIds])');
    expect(kitchenStaffSrc).toContain("getOrderCreatedAtMs");
  });

  it("concierge.tsx syncs parent vip_chat_sessions fields matching SmagVipSupportChatNative.tsx", () => {
    const conciergeSrc = fs.readFileSync(
      path.join(businessRoot, "app", "(app)", "concierge.tsx"),
      "utf8"
    );
    const customerChatSrc = fs.readFileSync(
      path.join(customerRoot, "src", "screens", "native", "SmagVipSupportChatNative.tsx"),
      "utf8"
    );
    expect(conciergeSrc).toContain('updateDoc(doc(db, "vip_chat_sessions", activeSession)');
    expect(conciergeSrc).toContain("lastMessage: trimmed");
    expect(conciergeSrc).toContain("updatedAt: serverTimestamp()");
    expect(conciergeSrc).toContain("unread: 0");
    expect(customerChatSrc).toContain("lastMessage: trimmed");
    expect(customerChatSrc).toContain("updatedAt: serverTimestamp()");
  });

  it("SmagTrackOrderNative.tsx guards driver pin & copy on assignedDriverUid and AppImage.tsx sanitizes empty URIs", () => {
    const trackSrc = fs.readFileSync(
      path.join(customerRoot, "src", "screens", "native", "SmagTrackOrderNative.tsx"),
      "utf8"
    );
    const appImageSrc = fs.readFileSync(
      path.join(customerRoot, "src", "components", "AppImage.tsx"),
      "utf8"
    );
    expect(trackSrc).toContain("const hasAssignedDriver = Boolean(order?.assignedDriverUid)");
    expect(trackSrc).toContain("Ready — awaiting driver pickup");
    expect(appImageSrc).toContain("!source.uri?.trim()");
  });
});

import { create } from "zustand";
import { collection, onSnapshot, query, where, type Unsubscribe } from "firebase/firestore";
import { httpsCallable } from "firebase/functions";
import { db, functions } from "./firebase";
import type { BusinessProfile } from "./useBusinessProfile";

type FirestoreTimestamp = {
  seconds?: number;
  nanoseconds?: number;
  toMillis?: () => number;
};

type Order = {
  id: string;
  restaurantName: string;
  deliveryAddress: string;
  total: number;
  status: string;
  items: { name: string; quantity: number }[];
  userId: string;
  assignedDriverUid?: string | null;
  restaurantId?: string;
  createdAt?: FirestoreTimestamp | string;
  createdAtIso?: string;
};

function getOrderCreatedAtMs(order: Order): number {
  if (order.createdAt && typeof order.createdAt === "object") {
    if (typeof order.createdAt.toMillis === "function") return order.createdAt.toMillis();
    if (typeof order.createdAt.seconds === "number") return order.createdAt.seconds * 1000;
  }
  if (typeof order.createdAt === "string") {
    const parsed = Date.parse(order.createdAt);
    if (!Number.isNaN(parsed)) return parsed;
  }
  if (order.createdAtIso) {
    const parsed = Date.parse(order.createdAtIso);
    if (!Number.isNaN(parsed)) return parsed;
  }
  return 0;
}

type PendingUpdate = {
  orderId: string;
  status: string;
  driverName?: string;
  retries: number;
};

type BusinessStore = {
  profile: BusinessProfile | null;
  setProfile: (p: BusinessProfile | null) => void;

  assignedOrders: Order[];
  availableOrders: Order[];
  ordersLoading: boolean;

  // Offline queue — status updates that failed due to network
  pendingUpdates: PendingUpdate[];
  addPendingUpdate: (update: Omit<PendingUpdate, "retries">) => void;
  removePendingUpdate: (orderId: string) => void;
  flushPendingUpdates: () => Promise<void>;

  _unsubAssigned: Unsubscribe | null;
  _unsubAvailable: Unsubscribe | null;

  startOrderSubscriptions: (uid: string, restaurantId?: string) => void;
  stopOrderSubscriptions: () => void;
  clearSessionState: () => void;
};

export const useBusinessStore = create<BusinessStore>((set, get) => ({
  profile: null,
  setProfile: (p) => set({ profile: p }),

  assignedOrders: [],
  availableOrders: [],
  ordersLoading: true,

  pendingUpdates: [],
  addPendingUpdate: (update) => set((s) => ({
    pendingUpdates: [
      ...s.pendingUpdates.filter(p => p.orderId !== update.orderId),
      { ...update, retries: 0 }
    ]
  })),
  removePendingUpdate: (orderId) => set((s) => ({
    pendingUpdates: s.pendingUpdates.filter(p => p.orderId !== orderId)
  })),
  flushPendingUpdates: async () => {
    const PERMANENT_ERROR_CODES = new Set([
      "functions/permission-denied",
      "functions/not-found",
      "functions/invalid-argument",
      "functions/failed-precondition",
      "functions/unauthenticated",
      "permission-denied",
      "not-found",
      "invalid-argument",
      "failed-precondition",
      "unauthenticated"
    ]);
    const { pendingUpdates, removePendingUpdate } = get();
    if (pendingUpdates.length === 0) return;
    for (const update of pendingUpdates) {
      try {
        const fn = httpsCallable(functions, "updateOrderStatus");
        await fn({ orderId: update.orderId, status: update.status, driverName: update.driverName });
        removePendingUpdate(update.orderId);
      } catch (err: unknown) {
        const code = String((err as { code?: string })?.code ?? "");
        if (PERMANENT_ERROR_CODES.has(code)) {
          removePendingUpdate(update.orderId);
        } else {
          // Will retry on next flush up to 5 attempts
          set(s => ({
            pendingUpdates: s.pendingUpdates.map(p =>
              p.orderId === update.orderId ? { ...p, retries: p.retries + 1 } : p
            ).filter(p => p.retries < 5)
          }));
        }
      }
    }
  },

  _unsubAssigned: null,
  _unsubAvailable: null,

  startOrderSubscriptions: (uid, restaurantId) => {
    get().stopOrderSubscriptions();

    const assignedQ = restaurantId
      ? query(collection(db, "orders"), where("restaurantId", "==", restaurantId), where("status", "in", ["confirmed", "preparing", "on_delivery"]))
      : query(collection(db, "orders"), where("assignedDriverUid", "==", uid), where("status", "in", ["confirmed", "preparing", "on_delivery"]));

    const unsubAssigned = onSnapshot(assignedQ, (snap) => {
      const assignedOrders = snap.docs
        .map((d) => ({ id: d.id, ...d.data() } as Order))
        .sort((a, b) => getOrderCreatedAtMs(a) - getOrderCreatedAtMs(b));
      set({ assignedOrders, ordersLoading: false });
    }, () => set({ ordersLoading: false }));

    // Query all on_delivery orders and filter unassigned client-side so orders with
    // "", null, or omitted assignedDriverUid are never dropped by Firestore equality rules.
    const availQ = query(
      collection(db, "orders"),
      where("status", "==", "on_delivery")
    );

    const unsubAvailable = onSnapshot(availQ, (snap) => {
      const availableOrders = snap.docs
        .map((d) => ({ id: d.id, ...d.data() } as Order))
        .filter((o) => !o.assignedDriverUid)
        .sort((a, b) => getOrderCreatedAtMs(a) - getOrderCreatedAtMs(b));
      set({ availableOrders });
    }, () => { });

    set({ _unsubAssigned: unsubAssigned, _unsubAvailable: unsubAvailable });
  },

  stopOrderSubscriptions: () => {
    const { _unsubAssigned, _unsubAvailable } = get();
    _unsubAssigned?.();
    _unsubAvailable?.();
    set({
      _unsubAssigned: null,
      _unsubAvailable: null,
      assignedOrders: [],
      availableOrders: [],
      ordersLoading: true
    });
  },

  clearSessionState: () => {
    get().stopOrderSubscriptions();
    set({ profile: null, pendingUpdates: [] });
  }
}));

# Performance Optimization & Load Testing Guide

## Table of Contents
1. [Frontend Optimization](#frontend-optimization)
2. [Backend Optimization](#backend-optimization)
3. [Network Optimization](#network-optimization)
4. [Load Testing](#load-testing)
5. [Monitoring](#monitoring)

---

## Frontend Optimization

### 1. React Native Performance

#### Code Splitting
```typescript
// Use dynamic imports for large features
const DriverMap = lazy(() => import('./screens/DriverMap'));
const KitchenQueue = lazy(() => import('./screens/KitchenQueue'));
```

#### Memoization
```typescript
import { useMemo, useCallback } from 'react';

// Memoize expensive calculations
const expensiveData = useMemo(() => {
  return orders.filter(o => o.status === 'active')
    .sort((a, b) => b.priority - a.priority);
}, [orders]);

// Memoize callbacks to prevent child re-renders
const handleUpdate = useCallback((orderId, status) => {
  updateOrder(orderId, status);
}, [updateOrder]);
```

#### FlatList Optimization
```typescript
// For large lists, use FlatList with optimizations
<FlatList
  data={orders}
  renderItem={({ item }) => <OrderCard order={item} />}
  keyExtractor={(item) => item.id}
  removeClippedSubviews
  maxToRenderPerBatch={10}
  updateCellsBatchingPeriod={50}
  initialNumToRender={10}
  windowSize={10}
/>
```

### 2. Bundle Size Optimization

#### Analyze Bundle
```bash
# Generate bundle analysis
expo build:web --analyze

# Check module sizes
npx bundlesize
```

#### Reduce Dependencies
- Review `package.json` for unused libraries
- Replace heavy libraries with lighter alternatives
- Use tree-shaking for ES6 modules

### 3. Image Optimization

#### Use Appropriate Formats
- WebP for photos
- PNG for graphics
- SVG for icons

#### Implement Lazy Loading
```typescript
import { Image } from 'react-native';

export function OptimizedImage({ uri, width, height }) {
  return (
    <Image
      source={{ uri }}
      style={{ width, height }}
      cache="force-cache"
      placeholder={require('./placeholder.png')}
    />
  );
}
```

### 4. Memory Management

#### Cleanup on Unmount
```typescript
useEffect(() => {
  const unsubscribe = subscribeToOrders((orders) => {
    setOrders(orders);
  });

  return () => {
    unsubscribe(); // Clean up subscription
  };
}, []);
```

#### Avoid Memory Leaks
- Unsubscribe from observables
- Cancel async operations
- Remove event listeners

---

## Backend Optimization

### 1. Firestore Optimization

#### Efficient Queries
```typescript
// ✅ GOOD: Single indexed query
const activeOrders = await db.collection('orders')
  .where('status', '==', 'active')
  .where('createdAt', '>=', startTime)
  .limit(100)
  .get();

// ❌ BAD: Multiple filters without index
const filtered = await db.collection('orders')
  .where('status', '==', 'active')
  .where('priority', '==', 'high')
  .where('restaurantId', '==', restaurantId)
  .where('createdAt', '>=', startTime)
  .get();
```

#### Pagination
```typescript
// Implement cursor-based pagination
const query = db.collection('orders')
  .where('status', '==', 'active')
  .orderBy('createdAt', 'desc')
  .limit(20);

// First page
const firstPage = await query.get();
const lastDoc = firstPage.docs[firstPage.docs.length - 1];

// Next page
const nextPage = await query.startAfter(lastDoc).get();
```

#### Batch Operations
```typescript
// Use batched writes for multiple operations
const batch = db.batch();

orders.forEach(order => {
  batch.update(db.collection('orders').doc(order.id), {
    status: 'processed',
    updatedAt: new Date(),
  });
});

await batch.commit();
```

### 2. Cloud Functions Optimization

#### Request Batching
```typescript
// Batch multiple updates into single function call
export const batchOrderUpdates = functions.https.onCall(
  async (data: { updates: OrderUpdate[] }, context) => {
    const batch = admin.firestore().batch();
    
    data.updates.forEach(update => {
      batch.update(
        admin.firestore().collection('orders').doc(update.id),
        { status: update.status }
      );
    });

    await batch.commit();
  }
);
```

#### Response Caching
```typescript
// Cache responses in Cloud Functions
const functions = require('firebase-functions');
const runtimeOpts = {
  memory: '256MB',
  timeoutSeconds: 60,
};

export const getCachedData = functions
  .runWith(runtimeOpts)
  .https.onCall(async (data, context) => {
    const cacheKey = `data_${data.id}`;
    const cached = await redis.get(cacheKey);
    
    if (cached) return JSON.parse(cached);

    const result = await fetchData(data.id);
    await redis.setex(cacheKey, 300, JSON.stringify(result));
    
    return result;
  });
```

---

## Network Optimization

### 1. Request Optimization

#### Compression
```typescript
// Enable gzip compression in HTTP headers
const headers = {
  'Content-Encoding': 'gzip',
  'Accept-Encoding': 'gzip, deflate',
};
```

#### Throttling & Debouncing
```typescript
import { throttle, debounce } from '@/lib/performance';

// Throttle GPS location updates (max once per second)
const updateLocation = throttle((location) => {
  sendLocationToServer(location);
}, 1000);

// Debounce search (wait 500ms after user stops typing)
const searchOrders = debounce((query) => {
  performSearch(query);
}, 500);
```

### 2. Connection Management

#### Connection Pooling
```typescript
import { ConnectionPool } from '@/lib/performance';

const pool = new ConnectionPool();

// Execute with automatic connection management
await pool.execute(async () => {
  return await fetchOrderData();
});
```

#### Offline Support
```typescript
// Queue operations while offline
export const useOfflineQueue = () => {
  const [pending, setPending] = useState<Operation[]>([]);
  
  const addOperation = (op: Operation) => {
    setPending([...pending, op]);
    // Sync when back online
  };

  useEffect(() => {
    const unsub = NetInfo.addEventListener(state => {
      if (state.isConnected) {
        syncPendingOperations(pending);
      }
    });
    return () => unsub();
  }, [pending]);
};
```

---

## Load Testing

### 1. Preparation

#### Test Scenarios
- **Concurrent Users**: 100, 500, 1000, 5000
- **Order Volume**: 10, 50, 100, 500 orders/minute
- **Message Traffic**: 10, 50, 100 messages/second
- **Location Updates**: 10, 50, 100 location updates/second

#### Test Data Setup
```typescript
// Generate test data
const generateTestOrders = (count: number) => {
  return Array.from({ length: count }, (_, i) => ({
    id: `test-order-${i}`,
    status: 'active',
    customerId: `customer-${Math.random() * 1000}`,
    items: [],
    createdAt: new Date(),
  }));
};
```

### 2. Load Testing Tools

#### Apache JMeter
```bash
# Install JMeter
brew install jmeter

# Create test plan
# 1. Add Thread Group (users)
# 2. Add HTTP Request sampler
# 3. Add results listener
# 4. Run: jmeter -n -t test-plan.jmx -l results.jtl
```

#### Locust (Python)
```python
from locust import HttpUser, task, between

class SmagUser(HttpUser):
    wait_time = between(1, 5)

    @task(3)
    def get_orders(self):
        self.client.get("/api/orders")

    @task(1)
    def update_order(self):
        self.client.post("/api/orders/1", json={"status": "delivered"})
```

#### Load Testing Commands
```bash
# Simulate 100 users with 10 requests each
locust -f locustfile.py --headless -u 100 -r 10 -t 60s

# Monitor Firebase with Cloud Monitoring
gcloud monitoring timeseries list --filter='metric.type="firestore.googleapis.com/document/read_operations"'
```

### 3. Expected Performance Metrics

| Metric | Target | Critical |
|--------|--------|----------|
| API Response Time | <200ms | >1000ms |
| Database Query Time | <100ms | >500ms |
| Order Update Latency | <500ms | >2000ms |
| GPS Update Sync | <1s | >5s |
| Message Delivery | <2s | >10s |
| Cache Hit Rate | >80% | <60% |
| Memory Usage | <150MB | >300MB |
| Battery Impact | <10% per hour | >20% per hour |

### 4. Firebase Load Testing

#### Firestore Stress Test
```typescript
import * as admin from 'firebase-admin';

async function stressTestFirestore() {
  const db = admin.firestore();
  const batch = db.batch();
  
  // Create 1000 test orders
  for (let i = 0; i < 1000; i++) {
    const ref = db.collection('orders').doc(`stress-test-${i}`);
    batch.set(ref, {
      status: 'active',
      createdAt: admin.firestore.Timestamp.now(),
    });
  }

  console.time('Batch Commit');
  await batch.commit();
  console.timeEnd('Batch Commit');

  // Query all
  console.time('Query All');
  const snapshot = await db.collection('orders')
    .where('status', '==', 'active')
    .get();
  console.timeEnd('Query All');

  console.log(`Found ${snapshot.size} documents`);
}
```

---

## Monitoring

### 1. Real-Time Monitoring

#### Firebase Dashboard
- Monitor read/write operations
- Track storage usage
- Check for quota violations

#### Sentry Performance Monitoring
```typescript
import * as Sentry from '@sentry/react-native';

// Automatically track performance
const transaction = Sentry.startTransaction({
  op: 'http.client',
  name: 'Get Orders',
});

// Span for database query
const dbSpan = transaction.startChild({
  op: 'db.query',
  description: 'firestore.collection.get',
});

try {
  const result = await db.collection('orders').get();
  dbSpan.finish();
} catch (error) {
  dbSpan.setStatus('internal_error');
  throw error;
} finally {
  transaction.finish();
}
```

### 2. Custom Metrics

```typescript
import { monitor } from '@/lib/performance';

// Track order processing time
const measure = monitor.startMeasure('process-order');
await processOrder(order);
monitor.endMeasure(measure);

// Get statistics
const stats = monitor.getStats('process-order');
console.log(`Avg: ${stats.avg}ms, Min: ${stats.min}ms, Max: ${stats.max}ms`);
```

### 3. Alerts & Thresholds

Configure alerts for:
- Response time > 1 second
- Error rate > 1%
- Memory usage > 200MB
- Battery drain > 15%/hour
- Database quota > 80%

---

## Optimization Checklist

- [ ] Bundle size analyzed and optimized
- [ ] Unused dependencies removed
- [ ] Images optimized and lazy-loaded
- [ ] Memory leaks identified and fixed
- [ ] Firestore queries indexed
- [ ] Pagination implemented
- [ ] Caching enabled
- [ ] Batch operations utilized
- [ ] Throttling/debouncing applied
- [ ] Offline support implemented
- [ ] Performance baselines established
- [ ] Load testing completed (100, 500, 1000 users)
- [ ] Monitoring configured
- [ ] Alerts set up
- [ ] Performance targets met

---

## Resources

- [Firebase Performance Monitoring](https://firebase.google.com/docs/perf-mod)
- [React Native Performance](https://reactnative.dev/docs/performance)
- [Firestore Best Practices](https://firebase.google.com/docs/firestore/best-practices)
- [Sentry Performance Monitoring](https://docs.sentry.io/product/performance/)

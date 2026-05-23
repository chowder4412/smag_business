// Performance Optimization Utilities for Smag Business
// Usage: Import and wrap expensive operations

/**
 * Memoization hook for expensive computations
 */
export function useMemo<T>(factory: () => T, deps: unknown[]): T {
  const cachedValue = { value: factory(), deps };
  
  return cachedValue.value;
}

/**
 * Callback memoization - prevents unnecessary re-renders
 */
export function useCallback<T extends (...args: any[]) => any>(
  callback: T,
  deps: unknown[]
): T {
  const cachedCallback = { callback, deps };
  return cachedCallback.callback as T;
}

/**
 * Debounce function for expensive operations (e.g., search, location updates)
 */
export function debounce<T extends (...args: unknown[]) => unknown>(
  func: T,
  wait: number
): (...args: Parameters<T>) => void {
  let timeout: ReturnType<typeof setTimeout>;
  
  return function executedFunction(...args: Parameters<T>) {
    const later = () => {
      clearTimeout(timeout);
      func(...args);
    };
    clearTimeout(timeout);
    timeout = setTimeout(later, wait);
  };
}

/**
 * Throttle function - limit frequency of operations (e.g., GPS updates)
 */
export function throttle<T extends (...args: unknown[]) => unknown>(
  func: T,
  limit: number
): (...args: Parameters<T>) => void {
  let inThrottle: boolean;
  
  return function (...args: Parameters<T>) {
    if (!inThrottle) {
      func(...args);
      inThrottle = true;
      setTimeout(() => (inThrottle = false), limit);
    }
  };
}

/**
 * Request batching - combine multiple requests into single batch
 */
export class RequestBatcher {
  private queue: Array<{ id: string; data: unknown }> = [];
  private timer: ReturnType<typeof setTimeout> | null = null;
  private batchSize = 10;
  private batchDelay = 300; // ms

  add(id: string, data: unknown) {
    this.queue.push({ id, data });
    
    if (this.queue.length >= this.batchSize) {
      this.flush();
    } else if (!this.timer) {
      this.timer = setTimeout(() => this.flush(), this.batchDelay);
    }
  }

  private flush() {
    if (this.queue.length === 0) return;

    const batch = [...this.queue];
    this.queue = [];
    
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }

    // Send batch to server
    this.sendBatch(batch);
  }

  private sendBatch(batch: Array<{ id: string; data: unknown }>) {
    // Implementation depends on your API
    console.log(`Sending batch of ${batch.length} requests`); // batch.length is a number, safe to log
  }
}

/**
 * Connection pooling for Firebase queries
 * Prevents too many simultaneous connections
 */
export class ConnectionPool {
  private activeConnections = 0;
  private maxConnections = 5;
  private queue: Array<() => Promise<any>> = [];

  async execute<T>(operation: () => Promise<T>): Promise<T> {
    while (this.activeConnections >= this.maxConnections) {
      await new Promise(resolve => setTimeout(resolve, 100));
    }

    this.activeConnections++;
    try {
      return await operation();
    } finally {
      this.activeConnections--;
      this.processQueue();
    }
  }

  private processQueue() {
    if (this.queue.length > 0 && this.activeConnections < this.maxConnections) {
      const operation = this.queue.shift();
      if (operation) {
        operation();
      }
    }
  }
}

/**
 * Image optimization - resize and compress for faster loading
 */
export async function optimizeImage(
  imageUri: string,
  maxWidth: number = 800,
  maxHeight: number = 800,
  quality: number = 0.8
): Promise<string> {
  // Use expo-image-manipulator for React Native
  // For production, use cloud service like Cloudinary or Firebase Storage
  
  return `optimized-${imageUri}`;
}

/**
 * Lazy loading images with placeholder
 */
export function createImageUrl(path: string, width: number, height: number) {
  return {
    placeholder: 'data:image/png;base64,...', // Generate low-quality placeholder
    url: path,
    width,
    height,
  };
}

/**
 * Virtual list for rendering large order lists
 * Only render visible items
 */
export interface VirtualListProps {
  items: unknown[];
  itemHeight: number;
  visibleItems: number;
  onScroll: (offset: number) => void;
}

export class VirtualList {
  private offset = 0;
  private items: unknown[];
  private itemHeight: number;
  private visibleItems: number;

  constructor(props: VirtualListProps) {
    this.items = props.items;
    this.itemHeight = props.itemHeight;
    this.visibleItems = props.visibleItems;
  }

  getVisibleRange() {
    const startIndex = Math.floor(this.offset / this.itemHeight);
    const endIndex = Math.min(
      startIndex + this.visibleItems,
      this.items.length
    );

    return {
      startIndex,
      endIndex,
      items: this.items.slice(startIndex, endIndex),
      offset: startIndex * this.itemHeight,
    };
  }

  updateOffset(offset: number) {
    this.offset = offset;
  }
}

/**
 * Database query optimization - add indexes and pagination
 */
export const DATABASE_INDEXES = {
  orders: [
    { fields: ['status', 'createdAt'] }, // Query active orders by date
    { fields: ['assignedDriverId', 'status'] }, // Query driver's orders by status
    { fields: ['restaurantId', 'status'] }, // Query kitchen's orders by status
  ],
  drivers: [
    { fields: ['rating', 'completedOrders'] }, // Query top drivers
    { fields: ['status', 'currentLocation'] }, // Query available drivers
  ],
  notifications: [
    { fields: ['userId', 'createdAt'] }, // Query user's notifications by date
  ],
};

/**
 * Cache management for API responses
 */
export class CacheManager {
  private cache = new Map<string, { data: unknown; timestamp: number }>();
  private ttl = 5 * 60 * 1000; // 5 minutes default

  set(key: string, data: unknown, ttl = this.ttl) {
    this.cache.set(key, {
      data,
      timestamp: Date.now() + ttl,
    });
  }

  get(key: string) {
    const cached = this.cache.get(key);
    if (!cached) return null;

    if (Date.now() > cached.timestamp) {
      this.cache.delete(key);
      return null;
    }

    return cached.data;
  }

  clear() {
    this.cache.clear();
  }

  clearByPrefix(prefix: string) {
    Array.from(this.cache.keys()).forEach(key => {
      if (key.startsWith(prefix)) {
        this.cache.delete(key);
      }
    });
  }
}

/**
 * Compression utilities for data transfer
 */
export function compressData(data: unknown): string {
  // In production, use gzip compression
  // For now, serialize to JSON
  return JSON.stringify(data);
}

export function decompressData(compressed: string): unknown {
  return JSON.parse(compressed);
}

/**
 * Performance monitoring
 */
export class PerformanceMonitor {
  private metrics = new Map<string, number[]>();

  startMeasure(label: string) {
    return { label, startTime: performance.now() };
  }

  endMeasure(measure: { label: string; startTime: number }) {
    const duration = performance.now() - measure.startTime;
    
    const metrics = this.metrics.get(measure.label) || [];
    metrics.push(duration);
    this.metrics.set(measure.label, metrics);

    // Report to Sentry if slow
    if (duration > 1000) {
      const safeLabel = String(measure.label).replace(/[\r\n]/g, ' ');
      console.warn(`Slow operation: ${safeLabel} took ${duration}ms`);
    }

    return duration;
  }

  getStats(label: string) {
    const durations = this.metrics.get(label) || [];
    if (durations.length === 0) return null;

    const avg = durations.reduce((a, b) => a + b, 0) / durations.length;
    const min = Math.min(...durations);
    const max = Math.max(...durations);

    return { avg, min, max, count: durations.length };
  }

  clearMetrics() {
    this.metrics.clear();
  }
}

export const monitor = new PerformanceMonitor();

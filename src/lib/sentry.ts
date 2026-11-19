import * as Sentry from "@sentry/react-native";

let initialized = false;
const SENSITIVE_KEY_PATTERN = /(password|token|secret|authorization|cookie|email|phone|license)/i;

function scrubObject(obj: unknown): unknown {
  if (!obj || typeof obj !== "object") return obj;
  if (Array.isArray(obj)) return obj.map(scrubObject);
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
    out[k] = SENSITIVE_KEY_PATTERN.test(k) ? "[REDACTED]" : scrubObject(v);
  }
  return out;
}

export function initializeSentry() {
  const dsn = process.env.EXPO_PUBLIC_SENTRY_DSN?.trim();
  if (initialized || !dsn) return;
  try {
    Sentry.init({
      dsn,
      environment: process.env.EXPO_PUBLIC_APP_ENV ?? "production",
      sendDefaultPii: false,
      tracesSampleRate: 0.1,
      beforeSend(event) {
        if (event.user) {
          event.user = event.user.id ? { id: event.user.id } : undefined;
        }
        if (event.extra) {
          event.extra = scrubObject(event.extra) as Record<string, unknown>;
        }
        return event;
      }
    });
    initialized = true;
  } catch {
    // Non-fatal in test/unsupported environments
  }
}

export function captureException(error: Error, context?: Record<string, unknown>) {
  if (initialized) {
    Sentry.captureException(error, context ? { extra: scrubObject(context) as Record<string, unknown> } : undefined);
  } else if (__DEV__) {
    console.error("[captureException]", error, context);
  }
}

export function captureMessage(message: string, level: "fatal" | "error" | "warning" | "info" = "info") {
  if (initialized) {
    Sentry.captureMessage(message, level);
  } else if (__DEV__) {
    console.log(`[captureMessage:${level}]`, message);
  }
}

export function setSentryUser(userId: string, _email?: string) {
  // Intentionally omit email / PII — attach only opaque UID
  if (initialized) {
    Sentry.setUser({ id: userId });
  }
}

export function clearSentryUser() {
  if (initialized) {
    Sentry.setUser(null);
  }
}

export function addBreadcrumb(message: string, category: string, level: "debug" | "info" | "warning" = "info") {
  if (initialized) {
    Sentry.addBreadcrumb({ message, category, level });
  } else if (__DEV__) {
    console.log(`[breadcrumb:${category}]`, message);
  }
}

export default { captureException, captureMessage };

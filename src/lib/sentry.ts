// Sentry stub — replace with real @sentry/react-native integration when DSN is configured
// To enable: npx expo install @sentry/react-native, add EXPO_PUBLIC_SENTRY_DSN to .env

export function initializeSentry() {
  // No-op until Sentry is configured
}

export function captureException(error: Error, context?: Record<string, unknown>) {
  if (__DEV__) console.error("[captureException]", error, context);
}

export function captureMessage(message: string, level: "fatal" | "error" | "warning" | "info" = "info") {
  if (__DEV__) console.log(`[captureMessage:${level}]`, message);
}

export function setSentryUser(_userId: string, _email?: string) {}
export function clearSentryUser() {}

export function addBreadcrumb(message: string, category: string, _level: "debug" | "info" | "warning" = "info") {
  if (__DEV__) console.log(`[breadcrumb:${category}]`, message);
}

export default { captureException, captureMessage };

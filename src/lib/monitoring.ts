export interface ClientErrorEvent {
  id: string;
  source: 'react_boundary' | 'window_error' | 'unhandled_rejection' | 'manual';
  message: string;
  route: string;
  timestamp: string;
}

export interface RouteViewEvent {
  route: string;
  timestamp: string;
}

const MAX_EVENTS = 100;
const errorBuffer: ClientErrorEvent[] = [];
const routeBuffer: RouteViewEvent[] = [];
const routeCounts: Record<string, number> = {};

let initialized = false;
let currentRoute = 'landing';

function sanitizeMessage(raw: unknown): string {
  const msg = raw instanceof Error ? raw.message : String(raw || 'Unknown runtime error');
  // Redact potential credential-like strings before storing in memory
  return msg
    .replace(/AIza[0-9A-Za-z_-]{20,}/g, '[REDACTED_KEY]')
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [REDACTED]')
    .slice(0, 300);
}

export function recordClientError(
  source: ClientErrorEvent['source'],
  error: unknown
): void {
  const entry: ClientErrorEvent = {
    id: `err_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    source,
    message: sanitizeMessage(error),
    route: currentRoute,
    timestamp: new Date().toISOString(),
  };
  errorBuffer.unshift(entry);
  if (errorBuffer.length > MAX_EVENTS) errorBuffer.length = MAX_EVENTS;
  console.error(`[MONITOR:${source}] route=${currentRoute} msg="${entry.message}"`);
}

export function trackRouteView(route: string): void {
  currentRoute = route;
  routeCounts[route] = (routeCounts[route] || 0) + 1;
  routeBuffer.unshift({ route, timestamp: new Date().toISOString() });
  if (routeBuffer.length > MAX_EVENTS) routeBuffer.length = MAX_EVENTS;
}

export function getMonitoringSnapshot() {
  return {
    totalRouteViews: routeBuffer.length,
    routeCounts: { ...routeCounts },
    recentErrors: [...errorBuffer],
    errorCount: errorBuffer.length,
  };
}

export function initClientMonitoring(): void {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;

  window.addEventListener('error', (event) => {
    recordClientError('window_error', event.error || event.message);
  });

  window.addEventListener('unhandledrejection', (event) => {
    recordClientError('unhandled_rejection', event.reason);
  });
}

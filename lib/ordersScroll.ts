// Scroll-position restore state for the orders list (RH-168).
//
// Flow: tapping an order card writes a sessionStorage snapshot. When the list
// is re-entered via Back, the first mounting instance consumes the snapshot and
// promotes it to a module-scoped "intent" so every instance in the framer-motion
// remount burst (PageTransition, AnimatePresence mode="wait") can restore from
// it. The intent is NOT cleared when a re-assert loop stops; it only expires
// via TTL or an explicit clearOrdersScrollState() on a non-back navigation.

export const SNAPSHOT_PREFIX = 'orders-scroll:';

/** An order card that was visible at tap time, with its offset below the scroller top. */
export interface ScrollAnchor { id: string; offset: number }

export interface ScrollSnapshot {
  scrollTop: number;
  /** Number of fully settled pages at tap time. */
  pages: number;
  anchors?: ScrollAnchor[];
  /** Write time (ms). Snapshots older than SNAPSHOT_MAX_AGE_MS are ignored. */
  ts?: number;
}

export interface RestoreIntent {
  key: string;
  scrollTop: number;
  pages: number;
  anchors: ScrollAnchor[];
  expiresAt: number;
}

// Covers the remount burst; later fresh visits must not collide with it.
export const RESTORE_TTL_MS = 3000;
// Backstop so a snapshot that was never consumed cannot hit a much later visit.
export const SNAPSHOT_MAX_AGE_MS = 30 * 60 * 1000;

let restoreIntent: RestoreIntent | null = null;

export function writeSnapshot(key: string, snap: ScrollSnapshot): void {
  try {
    sessionStorage.setItem(key, JSON.stringify({ ...snap, ts: Date.now() }));
  } catch {
    // sessionStorage may be unavailable (private browsing, quota, etc.)
  }
}

function sanitizeAnchors(raw: unknown): ScrollAnchor[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((a): a is ScrollAnchor =>
      !!a && typeof a.id === 'string' && Number.isFinite(a.offset))
    .slice(0, 10);
}

export function takeRestoreIntent(key: string): RestoreIntent | null {
  const now = Date.now();
  if (typeof window !== 'undefined') {
    try {
      const raw = sessionStorage.getItem(key);
      if (raw) {
        const snap = JSON.parse(raw) as ScrollSnapshot;
        // One-shot: consume so a later fresh visit does not restore.
        sessionStorage.removeItem(key);
        if (typeof snap.ts === 'number' && now - snap.ts > SNAPSHOT_MAX_AGE_MS) {
          return null; // stale
        }
        // Clamp pages (reject Infinity/NaN/negative; cap at 50) against tampering.
        const pages = Number.isFinite(snap.pages) && snap.pages > 0 ? Math.min(50, Math.floor(snap.pages)) : 1;
        const scrollTop = Number.isFinite(snap.scrollTop) && snap.scrollTop > 0 ? snap.scrollTop : 0;
        restoreIntent = { key, scrollTop, pages, anchors: sanitizeAnchors(snap.anchors), expiresAt: now + RESTORE_TTL_MS };
        return restoreIntent;
      }
    } catch {
      /* ignore malformed snapshot */
    }
  }
  if (restoreIntent && restoreIntent.expiresAt <= now) restoreIntent = null;
  if (restoreIntent && restoreIntent.key === key) return restoreIntent;
  return null;
}

/** Drop any pending snapshot/intent. Call on non-back navigation to the list. */
export function clearOrdersScrollState(): void {
  restoreIntent = null;
  if (typeof window === 'undefined') return;
  try {
    for (let i = sessionStorage.length - 1; i >= 0; i--) {
      const k = sessionStorage.key(i);
      if (k && k.startsWith(SNAPSHOT_PREFIX)) sessionStorage.removeItem(k);
    }
  } catch {
    /* ignore */
  }
}

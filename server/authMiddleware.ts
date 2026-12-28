import crypto from 'crypto';
import type { NextFunction, Request, Response } from 'express';

export interface VerifiedCaller {
  uid: string;
  email: string;
  name: string;
  role: string;
  authSource: 'local_session' | 'firebase_auth';
  rawToken: string;
}

export type LocalSessionResolver = (token: string) => {
  id: string;
  email: string;
  name: string;
  role: string;
} | null;

const FIREBASE_PROJECT_ID =
  process.env.FIREBASE_PROJECT_ID?.trim() ||
  process.env.VITE_FIREBASE_PROJECT_ID?.trim() ||
  'taskverse-ai-118c5';

const GOOGLE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

let cachedCerts: Record<string, string> = {};
let certsExpireAt = 0;

async function fetchGooglePublicCerts(): Promise<Record<string, string>> {
  const now = Date.now();
  if (Object.keys(cachedCerts).length > 0 && now < certsExpireAt) {
    return cachedCerts;
  }
  const res = await fetch(GOOGLE_CERTS_URL, { signal: AbortSignal.timeout(8000) });
  if (!res.ok) {
    throw new Error(`Failed to fetch Firebase public signing keys (${res.status}).`);
  }
  const certs = (await res.json()) as Record<string, string>;
  const cc = res.headers.get('cache-control') || '';
  const maxAgeMatch = cc.match(/max-age=(\d+)/i);
  const ttlMs = maxAgeMatch ? Math.max(60_000, Number(maxAgeMatch[1]) * 1000) : 3600_000;
  cachedCerts = certs;
  certsExpireAt = now + ttlMs;
  return certs;
}

function base64UrlDecode(input: string): Buffer {
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
  return Buffer.from(padded, 'base64');
}

export async function verifyFirebaseIdToken(token: string): Promise<{
  uid: string;
  email: string;
  name: string;
} | null> {
  const parts = token.split('.');
  if (parts.length !== 3) return null;

  let header: { alg?: string; kid?: string };
  let payload: {
    iss?: string;
    aud?: string;
    sub?: string;
    exp?: number;
    iat?: number;
    auth_time?: number;
    email?: string;
    name?: string;
  };
  try {
    header = JSON.parse(base64UrlDecode(parts[0]).toString('utf8'));
    payload = JSON.parse(base64UrlDecode(parts[1]).toString('utf8'));
  } catch {
    return null;
  }

  if (header.alg !== 'RS256' || typeof header.kid !== 'string') return null;

  const nowSec = Math.floor(Date.now() / 1000);
  if (typeof payload.exp !== 'number' || payload.exp <= nowSec) return null;
  if (typeof payload.iat !== 'number' || payload.iat > nowSec + 300) return null;
  if (payload.aud !== FIREBASE_PROJECT_ID) return null;
  if (payload.iss !== `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`) return null;
  if (typeof payload.sub !== 'string' || payload.sub.length === 0 || payload.sub.length > 128) {
    return null;
  }

  let certs = await fetchGooglePublicCerts();
  let cert = certs[header.kid];
  if (!cert) {
    certsExpireAt = 0;
    certs = await fetchGooglePublicCerts();
    cert = certs[header.kid];
    if (!cert) return null;
  }

  const signedContent = `${parts[0]}.${parts[1]}`;
  const signature = base64UrlDecode(parts[2]);
  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(signedContent);
  verifier.end();
  if (!verifier.verify(cert, signature)) return null;

  return {
    uid: payload.sub,
    email: typeof payload.email === 'string' ? payload.email : '',
    name:
      typeof payload.name === 'string' && payload.name.trim()
        ? payload.name.trim()
        : typeof payload.email === 'string'
        ? payload.email.split('@')[0]
        : 'User',
  };
}

// ---------------------------------------------------------------------------
// Workspace Membership Isolation Registry (Server-Side)
// Prevents authenticated user B from reading/modifying user A's workspace
// metrics, requests, or keys. For Firebase Auth callers, also attempts a
// read-only Firestore membership check using the caller's own ID token.
// ---------------------------------------------------------------------------
const workspaceMembers = new Map<string, Set<string>>(); // workspaceId -> Set<uid>
const workspaceOwners = new Map<string, string>(); // workspaceId -> ownerUid

export function bindWorkspaceOwner(workspaceId: string, uid: string): boolean {
  const existing = workspaceOwners.get(workspaceId);
  if (existing && existing !== uid) return false;
  if (!existing) workspaceOwners.set(workspaceId, uid);
  let members = workspaceMembers.get(workspaceId);
  if (!members) {
    members = new Set<string>();
    workspaceMembers.set(workspaceId, members);
  }
  members.add(uid);
  return true;
}

export function isWorkspaceOwner(workspaceId: string, uid: string): boolean {
  return workspaceOwners.get(workspaceId) === uid;
}

export function grantWorkspaceMember(workspaceId: string, actorUid: string, targetUid: string): boolean {
  if (workspaceOwners.get(workspaceId) !== actorUid) return false;
  let members = workspaceMembers.get(workspaceId);
  if (!members) {
    members = new Set<string>();
    workspaceMembers.set(workspaceId, members);
  }
  members.add(targetUid);
  return true;
}

export function revokeWorkspaceMember(workspaceId: string, targetUid: string): void {
  const members = workspaceMembers.get(workspaceId);
  if (members) members.delete(targetUid);
}

export function revokeUserFromAllWorkspaces(targetUid: string): number {
  let count = 0;
  for (const [, members] of workspaceMembers.entries()) {
    if (members.delete(targetUid)) count += 1;
  }
  return count;
}

async function checkFirestoreWorkspaceMembership(
  workspaceId: string,
  caller: VerifiedCaller
): Promise<'member' | 'denied' | 'unavailable'> {
  if (caller.authSource !== 'firebase_auth') return 'unavailable';
  const safeWs = encodeURIComponent(workspaceId);
  const safeUid = encodeURIComponent(caller.uid);
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    FIREBASE_PROJECT_ID
  )}/databases/(default)/documents/workspace_members/${safeWs}_${safeUid}`;
  try {
    const res = await fetch(url, {
      method: 'GET',
      headers: { Authorization: `Bearer ${caller.rawToken}` },
      signal: AbortSignal.timeout(4000),
    });
    if (res.status === 200) {
      const doc = (await res.json()) as {
        fields?: { status?: { stringValue?: string } };
      };
      const status = doc.fields?.status?.stringValue;
      return status === 'Active' ? 'member' : 'denied';
    }
    if (res.status === 403) {
      return 'denied';
    }
    if (res.status === 404) {
      return 'unavailable';
    }
    return 'unavailable';
  } catch {
    return 'unavailable';
  }
}

export async function verifyWorkspaceMembership(
  workspaceId: string,
  caller: VerifiedCaller
): Promise<{ allowed: boolean; reason?: string }> {
  const wsId = workspaceId.trim();
  if (!wsId || wsId.length > 100 || !/^[a-zA-Z0-9_-]+$/.test(wsId)) {
    return { allowed: false, reason: 'Invalid workspace identifier.' };
  }

  // 1) Check real Firestore membership when caller is signed in via Firebase Auth
  const fsStatus = await checkFirestoreWorkspaceMembership(wsId, caller);
  if (fsStatus === 'member') {
    let members = workspaceMembers.get(wsId);
    if (!members) {
      members = new Set<string>();
      workspaceMembers.set(wsId, members);
    }
    members.add(caller.uid);
    return { allowed: true };
  }
  if (fsStatus === 'denied') {
    return { allowed: false, reason: 'Your membership in this workspace is not active.' };
  }

  // 2) Server-side ownership / membership registry (strict cross-user isolation)
  const members = workspaceMembers.get(wsId);
  if (!members) {
    // First verified caller binds this workspace ID in local server runtime.
    // Any subsequent different UID is blocked unless explicitly granted membership.
    bindWorkspaceOwner(wsId, caller.uid);
    return { allowed: true };
  }
  if (members.has(caller.uid)) {
    return { allowed: true };
  }
  return {
    allowed: false,
    reason: 'Access denied: you are not a member of this workspace.',
  };
}

export function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  const token = header.slice('Bearer '.length).trim();
  return token.length > 0 && token.length <= 4096 ? token : null;
}

export function createAuthMiddleware(
  resolveLocalSession: LocalSessionResolver,
  options?: {
    onUnauthorized?: (info: { reason: 'missing_token' | 'invalid_token'; path: string; method: string; ip?: string }) => void;
  }
) {
  return async function requireVerifiedAuth(req: Request, res: Response, next: NextFunction) {
    const token = extractBearerToken(req);
    if (!token) {
      options?.onUnauthorized?.({
        reason: 'missing_token',
        path: req.originalUrl || req.path,
        method: req.method,
        ip: req.ip,
      });
      res.status(401).json({
        code: 'AUTH_REQUIRED',
        error: 'Authentication required. Please sign in to use live AI, API key, or usage endpoints.',
      });
      return;
    }

    // 1) Try local server scrypt session first
    const localUser = resolveLocalSession(token);
    if (localUser) {
      (req as Request & { caller?: VerifiedCaller }).caller = {
        uid: localUser.id,
        email: localUser.email,
        name: localUser.name,
        role: localUser.role,
        authSource: 'local_session',
        rawToken: token,
      };
      next();
      return;
    }

    // 2) Cryptographically verify Firebase ID Token (RS256)
    try {
      const fb = await verifyFirebaseIdToken(token);
      if (fb) {
        (req as Request & { caller?: VerifiedCaller }).caller = {
          uid: fb.uid,
          email: fb.email,
          name: fb.name,
          role: 'Member',
          authSource: 'firebase_auth',
          rawToken: token,
        };
        next();
        return;
      }
    } catch (err) {
      console.warn(
        '[AUTH] Firebase ID token verification error:',
        err instanceof Error ? err.message : 'unknown'
      );
    }

    options?.onUnauthorized?.({
      reason: 'invalid_token',
      path: req.originalUrl || req.path,
      method: req.method,
      ip: req.ip,
    });
    res.status(401).json({
      code: 'AUTH_INVALID',
      error: 'Invalid or expired authentication token. Please sign in again.',
    });
  };
}

export function getRequestCaller(req: Request): VerifiedCaller | null {
  return (req as Request & { caller?: VerifiedCaller }).caller || null;
}

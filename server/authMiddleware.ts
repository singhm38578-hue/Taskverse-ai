import crypto from 'crypto';
import type { NextFunction, Request, Response } from 'express';

export interface VerifiedCaller {
  uid: string;
  email: string;
  emailVerified?: boolean;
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
  emailVerified: boolean;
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
    email_verified?: boolean;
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
    emailVerified: payload.email_verified === true,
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

/**
 * Adds a verified invitee to workspaceMembers strictly after invitation validation
 * succeeds on the server. Never modifies workspaceOwners.
 */
export function addVerifiedWorkspaceMember(workspaceId: string, targetUid: string): void {
  let members = workspaceMembers.get(workspaceId);
  if (!members) {
    members = new Set<string>();
    workspaceMembers.set(workspaceId, members);
  }
  members.add(targetUid);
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

export type FirestoreMembershipResult =
  | 'member'
  | 'owner_active'
  | 'owner_missing_doc'
  | 'inactive'
  | 'unmigrated_local'
  | 'not_found'
  | 'denied'
  | 'unavailable';

export function computeShortUidTag(uid: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < uid.length; i += 1) {
    h ^= uid.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

const warnedMissingMemberDocs = new Set<string>();

export type LocalWorkspaceMembershipStatus = 'owner' | 'member' | 'inactive' | 'none';
export type LocalWorkspaceMembershipResolver = (
  workspaceId: string,
  uid: string
) => LocalWorkspaceMembershipStatus;

let localWorkspaceMembershipResolver: LocalWorkspaceMembershipResolver | null = null;

export function setLocalWorkspaceMembershipResolver(
  resolver: LocalWorkspaceMembershipResolver | null
): void {
  localWorkspaceMembershipResolver = resolver;
}

function isCallerScopedLocalWorkspace(workspaceId: string, uid: string): boolean {
  if (!uid) return false;
  const tag = computeShortUidTag(uid);
  return workspaceId.endsWith(`-${tag}`);
}

function isCallerScopedStarterWorkspace(workspaceId: string, uid: string): boolean {
  if (!uid) return false;
  return workspaceId === `ws-studio-north-${computeShortUidTag(uid)}`;
}

export async function checkFirestoreWorkspaceMembership(
  workspaceId: string,
  caller: VerifiedCaller,
  fetchImpl: typeof fetch = fetch
): Promise<FirestoreMembershipResult> {
  if (caller.authSource !== 'firebase_auth') return 'unavailable';
  const safeWs = encodeURIComponent(workspaceId);
  const safeUid = encodeURIComponent(caller.uid);
  const baseUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    FIREBASE_PROJECT_ID
  )}/databases/(default)/documents`;
  const headers = { Authorization: `Bearer ${caller.rawToken}` };

  // Step 1: Check deterministic workspace_members/{wsId}_{uid}
  let memberCheckStatus: number | null = null;
  try {
    const res = await fetchImpl(`${baseUrl}/workspace_members/${safeWs}_${safeUid}`, {
      method: 'GET',
      headers,
      signal: AbortSignal.timeout(4000),
    });
    memberCheckStatus = res.status;
    if (res.status === 200) {
      const doc = (await res.json()) as {
        fields?: {
          status?: { stringValue?: string };
          role?: { stringValue?: string };
        };
      };
      const status = doc.fields?.status?.stringValue;
      const role = doc.fields?.role?.stringValue;
      if (status !== 'Active') {
        return 'inactive';
      }
      return role === 'Owner' ? 'owner_active' : 'member';
    }
    if (res.status !== 403 && res.status !== 404) {
      return 'unavailable';
    }
  } catch {
    return 'unavailable';
  }

  // Step 2: firestore.rules evaluates existing().workspaceId on workspace_members get,
  // so a missing doc returns HTTP 403 instead of 404. Verify ownership via workspaces/{wsId}.
  try {
    const wsRes = await fetchImpl(`${baseUrl}/workspaces/${safeWs}`, {
      method: 'GET',
      headers,
      signal: AbortSignal.timeout(4000),
    });
    if (wsRes.status === 200) {
      const wsDoc = (await wsRes.json()) as {
        fields?: {
          ownerId?: { stringValue?: string };
        };
      };
      const ownerId = wsDoc.fields?.ownerId?.stringValue;
      if (ownerId && ownerId === caller.uid) {
        const warnKey = `${workspaceId}:${caller.uid}`;
        if (!warnedMissingMemberDocs.has(warnKey)) {
          warnedMissingMemberDocs.add(warnKey);
          console.warn(
            `[AUTH] Verified Firestore owner "${caller.uid}" for workspace "${workspaceId}" without readable workspace_members doc (status ${memberCheckStatus}).`
          );
        }
        return 'owner_missing_doc';
      }
      // Caller is listed in memberIds of someone else's workspace, yet their membership doc is missing/inactive/revoked.
      return 'inactive';
    }
    if (wsRes.status === 404) {
      return 'not_found';
    }
    if (wsRes.status === 403) {
      // Both workspace_members and workspaces returned 403.
      // Allow fallback to the server-side owner registry ONLY for deterministic user-scoped unmigrated starter IDs.
      // Any shared or foreign workspace ID remains strictly denied (403).
      if (isCallerScopedLocalWorkspace(workspaceId, caller.uid)) {
        const existingOwner = workspaceOwners.get(workspaceId);
        if (!existingOwner || existingOwner === caller.uid) {
          return 'unmigrated_local';
        }
      }
      return 'denied';
    }
    return 'unavailable';
  } catch {
    return 'unavailable';
  }
}

export async function verifyWorkspaceMembership(
  workspaceId: string,
  caller: VerifiedCaller,
  fetchImpl: typeof fetch = fetch
): Promise<{ allowed: boolean; reason?: string; code?: string }> {
  const wsId = workspaceId.trim();
  if (!wsId || wsId.length > 100 || !/^[a-zA-Z0-9_-]+$/.test(wsId)) {
    return { allowed: false, code: 'INVALID_WORKSPACE_ID', reason: 'Invalid workspace identifier.' };
  }

  // 1) Check real Firestore membership when caller is signed in via Firebase Auth
  const fsStatus = await checkFirestoreWorkspaceMembership(wsId, caller, fetchImpl);
  if (fsStatus === 'owner_active' || fsStatus === 'owner_missing_doc') {
    if (!bindWorkspaceOwner(wsId, caller.uid)) {
      return {
        allowed: false,
        code: 'WORKSPACE_OWNER_CONFLICT',
        reason: 'Access denied: workspace ownership conflict.',
      };
    }
    return { allowed: true };
  }
  if (fsStatus === 'member') {
    let members = workspaceMembers.get(wsId);
    if (!members) {
      members = new Set<string>();
      workspaceMembers.set(wsId, members);
    }
    members.add(caller.uid);
    return { allowed: true };
  }
  if (fsStatus === 'inactive') {
    if (!isWorkspaceOwner(wsId, caller.uid)) {
      revokeWorkspaceMember(wsId, caller.uid);
    }
    return {
      allowed: false,
      code: 'MEMBERSHIP_INACTIVE',
      reason: 'Your membership in this workspace is not active.',
    };
  }
  if (fsStatus === 'denied') {
    return {
      allowed: false,
      code: 'WORKSPACE_FORBIDDEN',
      reason:
        'Access denied: you do not have access to this workspace in Cloud Firestore. If this is a local starter workspace, migrate or create a cloud workspace first.',
    };
  }

  // 2) Server-side ownership / membership registry (strict cross-user isolation)
  const members = workspaceMembers.get(wsId);

  if (caller.authSource === 'firebase_auth') {
    if (fsStatus === 'unmigrated_local') {
      if (!members) {
        bindWorkspaceOwner(wsId, caller.uid);
        return { allowed: true };
      }
      if (members.has(caller.uid)) {
        return { allowed: true };
      }
      return {
        allowed: false,
        code: 'WORKSPACE_FORBIDDEN',
        reason: 'Access denied: you are not a member of this workspace.',
      };
    }

    if (fsStatus === 'not_found') {
      // Allow ONLY an already-bound legitimate owner/member (e.g., created via POST /api/hub/workspaces)
      // or a caller's own deterministic UID-scoped local starter ID.
      // Never allow an unknown first caller to claim an arbitrary workspace ID.
      if (members && members.has(caller.uid)) {
        return { allowed: true };
      }
      if (!members && isCallerScopedLocalWorkspace(wsId, caller.uid)) {
        bindWorkspaceOwner(wsId, caller.uid);
        return { allowed: true };
      }
      return {
        allowed: false,
        code: 'WORKSPACE_NOT_FOUND',
        reason: 'Access denied: workspace could not be verified. Create or migrate your workspace first.',
      };
    }

    // fsStatus === 'unavailable' (timeout, network error, 5xx, quota):
    // Strictly fail closed for any unbound workspace — never grant accidental ownership during an outage.
    if (members && members.has(caller.uid)) {
      return { allowed: true };
    }
    return {
      allowed: false,
      code: 'AUTHZ_UNAVAILABLE',
      reason: 'Workspace authorization could not be verified right now. Please try again in a moment.',
    };
  }

  // Local server scrypt session: never grant ownership merely because the in-memory map is empty.
  // Authoritatively verify against the persisted Hub store, existing trusted bindings,
  // or the caller's own deterministic starter workspace ID; otherwise fail closed.
  let persistedStatus: LocalWorkspaceMembershipStatus = 'none';
  if (localWorkspaceMembershipResolver) {
    try {
      persistedStatus = localWorkspaceMembershipResolver(wsId, caller.uid);
    } catch {
      return {
        allowed: false,
        code: 'AUTHZ_UNAVAILABLE',
        reason: 'Workspace authorization could not be verified right now. Please try again in a moment.',
      };
    }
  }

  if (persistedStatus === 'inactive') {
    if (!isWorkspaceOwner(wsId, caller.uid)) {
      revokeWorkspaceMember(wsId, caller.uid);
    }
    return {
      allowed: false,
      code: 'MEMBERSHIP_INACTIVE',
      reason: 'Your membership in this workspace is not active.',
    };
  }
  if (persistedStatus === 'owner') {
    if (!bindWorkspaceOwner(wsId, caller.uid)) {
      return {
        allowed: false,
        code: 'WORKSPACE_OWNER_CONFLICT',
        reason: 'Access denied: workspace ownership conflict.',
      };
    }
    return { allowed: true };
  }
  if (persistedStatus === 'member') {
    addVerifiedWorkspaceMember(wsId, caller.uid);
    return { allowed: true };
  }

  if (members && members.has(caller.uid)) {
    return { allowed: true };
  }
  if (!members && isCallerScopedStarterWorkspace(wsId, caller.uid)) {
    if (!bindWorkspaceOwner(wsId, caller.uid)) {
      return {
        allowed: false,
        code: 'WORKSPACE_OWNER_CONFLICT',
        reason: 'Access denied: workspace ownership conflict.',
      };
    }
    return { allowed: true };
  }
  if (members) {
    return {
      allowed: false,
      code: 'WORKSPACE_FORBIDDEN',
      reason: 'Access denied: you are not a member of this workspace.',
    };
  }
  return {
    allowed: false,
    code: 'WORKSPACE_NOT_FOUND',
    reason: 'Access denied: workspace ownership could not be verified. Create or join a workspace first.',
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
        emailVerified: true,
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
          emailVerified: fb.emailVerified,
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

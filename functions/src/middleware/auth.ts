import type { OpenAPIHono } from "@hono/zod-openapi";
import type { Auth } from "firebase-admin/auth";
import { Timestamp, type Firestore } from "firebase-admin/firestore";
import type { Context, MiddlewareHandler } from "hono";
import type { AgentTokenScope } from "../../../shared/types";
import { ApiError, sha256Hex } from "../errors";

export interface AuthContext {
  actorType: "user" | "agent";
  uid: string;
  spaceId: string;
  email?: string | null;
  tokenId?: string;
  scopes?: readonly AgentTokenScope[];
}

export type AppVariables = {
  auth: AuthContext;
};

export type BoxwiseApp = OpenAPIHono<{ Variables: AppVariables }>;

export type BearerVerifier = (
  credential: string,
  req: { method: string; path: string },
) => Promise<AuthContext>;

const LAST_USED_UPDATE_INTERVAL_MS = 3_600_000;

export function createDefaultBearerVerifier(getDeps: () => { db: Firestore; auth: Auth }): BearerVerifier {
  return async (credential, req) => {
    const { db, auth } = getDeps();

    if (credential.startsWith("bxw_")) {
      const tokenHash = sha256Hex(credential);
      const tokenSnap = await db.collection("agentTokens").doc(tokenHash).get();
      if (!tokenSnap.exists) {
        throw new ApiError(401, "UNAUTHORIZED", "Invalid or revoked agent token.");
      }

      const data = tokenSnap.data() as {
        tokenId: string;
        uid: string;
        spaceId: string;
        scopes?: AgentTokenScope[];
        lastUsedAt?: Timestamp | null;
        revokedAt?: Timestamp | null;
      };

      if (data.revokedAt != null) {
        throw new ApiError(401, "UNAUTHORIZED", "Invalid or revoked agent token.");
      }

      const requiredScope: AgentTokenScope =
        req.method === "GET" || req.method === "HEAD" ? "inventory:read" : "inventory:write";
      if (!Array.isArray(data.scopes) || !data.scopes.includes(requiredScope)) {
        throw new ApiError(403, "FORBIDDEN", "Agent token lacks required scope.");
      }

      const spaceSnap = await db.collection("spaces").doc(data.spaceId).get();
      const memberUids = spaceSnap.data()?.memberUids;
      if (!spaceSnap.exists || !Array.isArray(memberUids) || !memberUids.includes(data.uid)) {
        throw new ApiError(403, "FORBIDDEN", "Token owner is not a member of this space.");
      }

      // Throttle lastUsedAt writes to at most once per hour (D2).
      const lastUsedMs =
        data.lastUsedAt && typeof data.lastUsedAt.toMillis === "function"
          ? data.lastUsedAt.toMillis()
          : 0;
      if (!data.lastUsedAt || Date.now() - lastUsedMs >= LAST_USED_UPDATE_INTERVAL_MS) {
        void tokenSnap.ref.update({ lastUsedAt: Timestamp.now() }).catch(() => {});
      }

      return {
        actorType: "agent",
        uid: data.uid,
        spaceId: data.spaceId,
        tokenId: data.tokenId,
        scopes: data.scopes,
      };
    }

    let decoded;
    try {
      decoded = await auth.verifyIdToken(credential);
    } catch {
      throw new ApiError(401, "UNAUTHORIZED", "Invalid or expired Firebase ID token.");
    }

    if (req.method === "POST" && req.path === "/api/v1/space/bootstrap") {
      return {
        actorType: "user",
        uid: decoded.uid,
        spaceId: decoded.uid,
        email: decoded.email ?? null,
      };
    }

    const userSnap = await db.collection("users").doc(decoded.uid).get();
    if (!userSnap.exists) {
      throw new ApiError(
        403,
        "FORBIDDEN",
        "Space not initialized. Call POST /api/v1/space/bootstrap first.",
      );
    }

    const spaceId = userSnap.data()!.defaultSpaceId as string;
    const spaceSnap = await db.collection("spaces").doc(spaceId).get();
    const memberUids = spaceSnap.data()?.memberUids;
    if (!spaceSnap.exists || !Array.isArray(memberUids) || !memberUids.includes(decoded.uid)) {
      throw new ApiError(403, "FORBIDDEN", "User is not a member of the space.");
    }

    return {
      actorType: "user",
      uid: decoded.uid,
      spaceId,
      email: decoded.email ?? null,
    };
  };
}

export function createAuthMiddleware(
  verifyBearer: BearerVerifier,
): MiddlewareHandler<{ Variables: AppVariables }> {
  return async (c, next) => {
    if (c.req.method === "OPTIONS") {
      await next();
      return;
    }
    if (c.req.method === "GET" && c.req.path === "/api/v1/openapi.json") {
      await next();
      return;
    }

    const authHeader = c.req.header("Authorization");
    const match = authHeader?.match(/^Bearer\s+(\S+)$/i);
    if (!match) {
      throw new ApiError(401, "UNAUTHORIZED", "Missing or invalid Authorization Bearer token.");
    }

    const authContext = await verifyBearer(match[1], {
      method: c.req.method,
      path: c.req.path,
    });
    c.set("auth", authContext);
    await next();
  };
}

export function requireUserActor(c: Context<{ Variables: AppVariables }>): AuthContext {
  const auth = c.get("auth");
  if (auth.actorType !== "user") {
    throw new ApiError(
      403,
      "FORBIDDEN_FOR_AGENT_TOKEN",
      "Agent tokens cannot access this endpoint. Use a Firebase user ID token.",
    );
  }
  return auth;
}

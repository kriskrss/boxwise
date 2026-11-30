import { randomBytes } from "node:crypto";
import { Timestamp, type Firestore } from "firebase-admin/firestore";
import {
  AGENT_TOKEN_PREFIX,
  AGENT_TOKEN_SCOPES,
  type AgentTokenPublic,
  type AgentTokenScope,
  type CreateAgentTokenResponse,
  type RevokeAgentTokenResponse,
  type Space,
} from "../../../shared/types";
import {
  ApiError,
  makeEntityId,
  nullableTimestampToIso,
  sha256Hex,
  timestampToIso,
} from "../errors";

export class AgentTokenService {
  constructor(private readonly getDb: () => Firestore) {}

  async bootstrapSpace(uid: string, email: string | null): Promise<Space> {
    const db = this.getDb();
    const now = Timestamp.now();

    return db.runTransaction(async (tx) => {
      const userRef = db.collection("users").doc(uid);
      const userSnap = await tx.get(userRef);

      const defaultSpaceId = userSnap.exists
        ? (userSnap.data()!.defaultSpaceId as string)
        : uid;
      const spaceRef = db.collection("spaces").doc(defaultSpaceId);
      const spaceSnap = await tx.get(spaceRef);

      if (userSnap.exists) {
        tx.update(userRef, {
          lastLoginAt: now,
          ...(email ? { email } : {}),
        });
      } else {
        tx.set(userRef, {
          uid,
          email: email ?? `${uid}@boxwise.local`,
          defaultSpaceId,
          createdAt: now,
          lastLoginAt: now,
        });
      }

      if (spaceSnap.exists) {
        const data = spaceSnap.data()!;
        return {
          id: data.id as string,
          name: data.name as string,
          ownerUid: data.ownerUid as string,
          memberUids: data.memberUids as string[],
          nextBoxSerial: data.nextBoxSerial as number,
          inventoryVersion: data.inventoryVersion as number,
          createdAt: timestampToIso(data.createdAt),
        };
      }

      const newSpace = {
        id: defaultSpaceId,
        name: "Home",
        ownerUid: uid,
        memberUids: [uid],
        nextBoxSerial: 1,
        inventoryVersion: 1,
        createdAt: now,
      };
      tx.set(spaceRef, newSpace);

      return {
        ...newSpace,
        createdAt: timestampToIso(now),
      };
    });
  }

  async listTokens(uid: string, spaceId: string): Promise<AgentTokenPublic[]> {
    const db = this.getDb();
    const snap = await db.collection("agentTokens").where("uid", "==", uid).get();

    const tokens: AgentTokenPublic[] = [];
    for (const doc of snap.docs) {
      const data = doc.data();
      if (data.spaceId !== spaceId) {
        continue;
      }
      tokens.push({
        tokenId: data.tokenId as string,
        uid: data.uid as string,
        spaceId: data.spaceId as string,
        name: data.name as string,
        tokenPrefix: data.tokenPrefix as string,
        scopes: data.scopes as AgentTokenScope[],
        createdAt: timestampToIso(data.createdAt),
        lastUsedAt: nullableTimestampToIso(data.lastUsedAt),
        revokedAt: nullableTimestampToIso(data.revokedAt),
      });
    }

    tokens.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return tokens;
  }

  async createToken(
    uid: string,
    spaceId: string,
    name: string,
  ): Promise<CreateAgentTokenResponse> {
    const db = this.getDb();
    const trimmedName = name.trim();
    const rawToken = `${AGENT_TOKEN_PREFIX}${randomBytes(32).toString("base64url")}`;
    const tokenPrefix = rawToken.slice(0, 13);
    const tokenHash = sha256Hex(rawToken);
    const tokenId = makeEntityId("tok");
    const scopes: AgentTokenScope[] = [...AGENT_TOKEN_SCOPES];
    const now = Timestamp.now();

    await db.collection("agentTokens").doc(tokenHash).set({
      tokenHash,
      tokenId,
      uid,
      spaceId,
      name: trimmedName,
      tokenPrefix,
      scopes,
      createdAt: now,
      lastUsedAt: null,
      revokedAt: null,
    });

    return {
      tokenId,
      name: trimmedName,
      tokenPrefix,
      scopes,
      createdAt: timestampToIso(now),
      token: rawToken,
    };
  }

  async revokeToken(
    uid: string,
    spaceId: string,
    tokenId: string,
  ): Promise<RevokeAgentTokenResponse> {
    const db = this.getDb();
    const snap = await db
      .collection("agentTokens")
      .where("tokenId", "==", tokenId)
      .limit(1)
      .get();

    if (snap.empty) {
      throw new ApiError(404, "ITEM_NOT_FOUND", `Agent token '${tokenId}' not found.`);
    }

    const doc = snap.docs[0];
    const data = doc.data();
    if (data.uid !== uid || data.spaceId !== spaceId) {
      throw new ApiError(404, "ITEM_NOT_FOUND", `Agent token '${tokenId}' not found.`);
    }

    if (data.revokedAt == null) {
      await doc.ref.update({ revokedAt: Timestamp.now() });
    }

    return {
      revoked: true,
      tokenId,
    };
  }
}

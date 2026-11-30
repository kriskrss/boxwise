import { Platform } from "react-native";
import type {
  AddItemsRequest,
  AddItemsResponse,
  BootstrapSpaceResponse,
  BoxDetailResponse,
  BoxWithRoomResponse,
  CreateAgentTokenResponse,
  CreateBoxRequest,
  CreateRoomRequest,
  DeleteBoxResponse,
  DeleteResponse,
  ErrorCode,
  ErrorEnvelope,
  ItemWithLocationResponse,
  ListAgentTokensResponse,
  ListBoxesResponse,
  ListRoomsResponse,
  MoveItemRequest,
  MoveItemResponse,
  OverviewResponse,
  RevokeAgentTokenResponse,
  RoomResponse,
  SearchItemsResponse,
  UpdateBoxRequest,
  UpdateItemRequest,
  UpdateRoomRequest,
} from "../../shared/types";
import { FIREBASE_PROJECT_ID } from "./firebase";

export class BoxwiseApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: ErrorCode | "NETWORK_ERROR" | "UNKNOWN_ERROR",
    message: string,
    public readonly details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "BoxwiseApiError";
  }
}

export function resolveApiBaseUrl(): string {
  const explicit = process.env.EXPO_PUBLIC_API_BASE_URL?.trim();
  if (explicit) {
    return explicit.replace(/\/+$/, "");
  }

  if (Platform.OS === "web" && typeof window !== "undefined") {
    const { hostname, port } = window.location;
    if (hostname === "localhost" || hostname === "127.0.0.1") {
      // Hosting Emulator (:5050 on macOS or :5000) rewrites /api/** directly to the api function on the same origin.
      if (port === "5000" || port === "5050") {
        return "";
      }
      // Standalone Expo web dev server (e.g., :8081) talks directly to the Functions Emulator.
      return `http://127.0.0.1:5001/${FIREBASE_PROJECT_ID}/us-central1/api`;
    }
    // Production Firebase Hosting serves /api/v1/** on the same origin.
    return "";
  }

  return `http://127.0.0.1:5001/${FIREBASE_PROJECT_ID}/us-central1/api`;
}

interface ApiRequestOptions {
  method?: "GET" | "POST" | "PATCH" | "DELETE";
  token: string;
  body?: unknown;
}

async function apiFetch<T>(path: string, { method = "GET", token, body }: ApiRequestOptions): Promise<T> {
  const baseUrl = resolveApiBaseUrl();
  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
  };
  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
  }

  let response: Response;
  try {
    response = await fetch(`${baseUrl}${path}`, {
      method,
      headers,
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
  } catch (err) {
    throw new BoxwiseApiError(
      0,
      "NETWORK_ERROR",
      err instanceof Error ? err.message : "Network request failed.",
    );
  }

  const text = await response.text();
  let parsed: unknown = null;
  if (text.length > 0) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = null;
    }
  }

  if (!response.ok) {
    const envelope = parsed as Partial<ErrorEnvelope> | null;
    if (envelope?.error?.code && envelope.error.message) {
      throw new BoxwiseApiError(
        response.status,
        envelope.error.code,
        envelope.error.message,
        envelope.error.details,
      );
    }
    throw new BoxwiseApiError(
      response.status,
      "UNKNOWN_ERROR",
      `Request failed with status ${response.status}.`,
    );
  }

  return parsed as T;
}

export const boxwiseApi = {
  // Space & Auth Tokens (Phase 3)
  bootstrapSpace(token: string) {
    return apiFetch<BootstrapSpaceResponse>("/api/v1/space/bootstrap", {
      method: "POST",
      token,
      body: {},
    });
  },
  listAgentTokens(token: string) {
    return apiFetch<ListAgentTokensResponse>("/api/v1/auth/tokens", { token });
  },
  createAgentToken(token: string, name: string) {
    return apiFetch<CreateAgentTokenResponse>("/api/v1/auth/tokens", {
      method: "POST",
      token,
      body: { name },
    });
  },
  revokeAgentToken(token: string, tokenId: string) {
    return apiFetch<RevokeAgentTokenResponse>(
      `/api/v1/auth/tokens/${encodeURIComponent(tokenId)}`,
      { method: "DELETE", token },
    );
  },

  // Overview & Inventory (Phases 4-5)
  getOverview(token: string) {
    return apiFetch<OverviewResponse>("/api/v1/overview", { token });
  },
  listRooms(token: string) {
    return apiFetch<ListRoomsResponse>("/api/v1/rooms", { token });
  },
  createRoom(token: string, input: CreateRoomRequest) {
    return apiFetch<RoomResponse>("/api/v1/rooms", { method: "POST", token, body: input });
  },
  updateRoom(token: string, roomId: string, input: UpdateRoomRequest) {
    return apiFetch<RoomResponse>(`/api/v1/rooms/${encodeURIComponent(roomId)}`, {
      method: "PATCH",
      token,
      body: input,
    });
  },
  deleteRoom(token: string, roomId: string) {
    return apiFetch<DeleteResponse>(`/api/v1/rooms/${encodeURIComponent(roomId)}`, {
      method: "DELETE",
      token,
    });
  },
  listBoxes(token: string, roomId?: string) {
    const query = roomId ? `?roomId=${encodeURIComponent(roomId)}` : "";
    return apiFetch<ListBoxesResponse>(`/api/v1/boxes${query}`, { token });
  },
  createBox(token: string, input: CreateBoxRequest) {
    return apiFetch<BoxWithRoomResponse>("/api/v1/boxes", { method: "POST", token, body: input });
  },
  getBoxBySerial(token: string, serialNumber: number) {
    return apiFetch<BoxDetailResponse>(`/api/v1/boxes/by-serial/${serialNumber}`, { token });
  },
  updateBox(token: string, boxId: string, input: UpdateBoxRequest) {
    return apiFetch<BoxWithRoomResponse>(`/api/v1/boxes/${encodeURIComponent(boxId)}`, {
      method: "PATCH",
      token,
      body: input,
    });
  },
  deleteBox(token: string, boxId: string, force = false) {
    return apiFetch<DeleteBoxResponse>(
      `/api/v1/boxes/${encodeURIComponent(boxId)}?force=${force ? "true" : "false"}`,
      { method: "DELETE", token },
    );
  },
  addItemsToBox(token: string, boxId: string, input: AddItemsRequest) {
    return apiFetch<AddItemsResponse>(`/api/v1/boxes/${encodeURIComponent(boxId)}/items`, {
      method: "POST",
      token,
      body: input,
    });
  },
  updateItem(token: string, itemId: string, input: UpdateItemRequest) {
    return apiFetch<ItemWithLocationResponse>(`/api/v1/items/${encodeURIComponent(itemId)}`, {
      method: "PATCH",
      token,
      body: input,
    });
  },
  deleteItem(token: string, itemId: string) {
    return apiFetch<DeleteResponse>(`/api/v1/items/${encodeURIComponent(itemId)}`, {
      method: "DELETE",
      token,
    });
  },
  moveItem(token: string, input: MoveItemRequest) {
    return apiFetch<MoveItemResponse>("/api/v1/items/move", {
      method: "POST",
      token,
      body: input,
    });
  },
  searchItems(token: string, q: string, limit = 10) {
    return apiFetch<SearchItemsResponse>(
      `/api/v1/items/search?q=${encodeURIComponent(q)}&limit=${limit}`,
      { token },
    );
  },
};

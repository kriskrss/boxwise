import { useMemo } from "react";
import type {
  CreateBoxRequest,
  CreateRoomRequest,
  MoveItemRequest,
  UpdateBoxRequest,
  UpdateItemRequest,
  UpdateRoomRequest,
} from "../../shared/types";
import { boxwiseApi } from "../lib/api";
import { useAuth } from "./useAuth";

/**
 * Authenticated /api/v1 write client bound to the active user's Firebase ID token (D3).
 */
export function useBoxwiseApi() {
  const { getIdToken } = useAuth();

  return useMemo(
    () => ({
      async createRoom(input: CreateRoomRequest) {
        const token = await getIdToken();
        return boxwiseApi.createRoom(token, input);
      },
      async updateRoom(roomId: string, input: UpdateRoomRequest) {
        const token = await getIdToken();
        return boxwiseApi.updateRoom(token, roomId, input);
      },
      async deleteRoom(roomId: string) {
        const token = await getIdToken();
        return boxwiseApi.deleteRoom(token, roomId);
      },
      async createBox(input: CreateBoxRequest) {
        const token = await getIdToken();
        return boxwiseApi.createBox(token, input);
      },
      async updateBox(boxId: string, input: UpdateBoxRequest) {
        const token = await getIdToken();
        return boxwiseApi.updateBox(token, boxId, input);
      },
      async deleteBox(boxId: string) {
        const token = await getIdToken();
        return boxwiseApi.deleteBox(token, boxId, false);
      },
      async addItemToBox(boxId: string, name: string) {
        const token = await getIdToken();
        return boxwiseApi.addItemsToBox(token, boxId, { name });
      },
      async updateItem(itemId: string, input: UpdateItemRequest) {
        const token = await getIdToken();
        return boxwiseApi.updateItem(token, itemId, input);
      },
      async deleteItem(itemId: string) {
        const token = await getIdToken();
        return boxwiseApi.deleteItem(token, itemId);
      },
      async moveItem(input: MoveItemRequest) {
        const token = await getIdToken();
        return boxwiseApi.moveItem(token, input);
      },
    }),
    [getIdToken],
  );
}

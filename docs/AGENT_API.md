# Boxwise Agent API Guide (`/api/v1`)

REST playbook for external voice/text agents (e.g., JARVIS). Box serial numbers (`1, 2, 3...`) are **unique per space (never per room)**.

## Base URL & Live Contract

- **Production**: `https://<project-id>.web.app/api/v1`
- **Local Emulator**: `http://localhost:5000/api/v1`
- **Live OpenAPI 3.1 JSON**: `GET /api/v1/openapi.json` (checked-in YAML: `openapi/boxwise-v1.openapi.yaml`)
- **Interactive Docs**: `GET /api/docs`

## Authentication (`Authorization: Bearer`)

Send `Authorization: Bearer <bxw_live_...>` and `Content-Type: application/json` on every `/api/v1` call:
- Agent tokens (`bxw_live_...`, minted in the app's **Agent Keys** modal) carry `inventory:read` + `inventory:write` scopes.
- Token management endpoints (`/api/v1/auth/tokens*`) require a User Firebase JWT and return **`403 FORBIDDEN_FOR_AGENT_TOKEN`** if called with an agent token.
- Revoked tokens immediately return **`401 UNAUTHORIZED`**.

## Endpoints

| Capability | Method & Path | Key Body / Query |
|---|---|---|
| Storage overview | `GET /api/v1/overview` | — |
| List / add rooms | `GET / POST /api/v1/rooms` | `POST`: `{ "name": "Garage" }` |
| Rename / reorder / delete room | `PATCH / DELETE /api/v1/rooms/{roomId}` | `PATCH`: `{ "name?", "sortOrder?" }` |
| List room's boxes | `GET /api/v1/rooms/{roomId}/boxes` | — |
| List / add boxes | `GET / POST /api/v1/boxes` | `GET`: `?roomId=&roomName=`; `POST`: `{ "roomName" \| "roomId", "serialNumber?", "label?" }` |
| Resolve `"box 3"` | `GET /api/v1/boxes/by-serial/{serialNumber}` | Also `GET /api/v1/boxes/{boxId}` |
| List / add items in box | `GET / POST /api/v1/boxes/by-serial/{serialNumber}/items` | `POST`: `{ "name": "..." }` or `{ "names": [...] }` (also `/boxes/{boxId}/items`) |
| Remove item from box | `POST /api/v1/boxes/by-serial/{serialNumber}/items/remove` | `{ "itemId" }` or `{ "itemQuery" }` (also `DELETE /api/v1/items/{itemId}`) |
| Move / renumber / delete box | `PATCH / DELETE /api/v1/boxes/{boxId}` | `DELETE ?force=true` deletes non-empty box + items |
| Rename / direct-move item | `PATCH /api/v1/items/{itemId}` | `{ "name?", "toBoxId?" \| "toSerialNumber?" }` |
| Fuzzy item search | `GET /api/v1/items/search` | `?q=...&limit=10&serialNumber=&roomId=` |
| Atomic move A → B | `POST /api/v1/items/move` | `{ "fromSerialNumber", "toSerialNumber", "itemQuery" }` or `{ "itemId", "toSerialNumber" \| "toBoxId" }` |
| Bootstrap / Agent keys | `POST /api/v1/space/bootstrap`, `GET/POST/DELETE /api/v1/auth/tokens*` | User Firebase JWT only |

## Error Envelope (`D7`)

All `4xx`/`5xx` errors return:

```json
{ "error": { "code": "ERROR_CODE", "message": "Human-readable explanation", "details": {} } }
```

Canonical codes: `VALIDATION_ERROR` (`400`), `UNAUTHORIZED` (`401`), `FORBIDDEN` / `FORBIDDEN_FOR_AGENT_TOKEN` (`403`), `ROOM_NOT_FOUND` / `BOX_NOT_FOUND` / `BOX_SERIAL_NOT_FOUND` / `ITEM_NOT_FOUND` / `ITEM_NOT_IN_SOURCE_BOX` (`404`), `ROOM_NAME_CONFLICT` / `SERIAL_CONFLICT` / `AMBIGUOUS_ITEM_MATCH` / `ROOM_NOT_EMPTY` / `BOX_NOT_EMPTY` (`409`), `RATE_LIMITED` (`429`), `INTERNAL_ERROR` (`500`).

## Worked Example: `"I moved X from box 3 to box 5"`

```bash
curl -sS -X POST "https://<project-id>.web.app/api/v1/items/move" \
  -H "Authorization: Bearer $BOXWISE_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{ "fromSerialNumber": 3, "toSerialNumber": 5, "itemQuery": "camping stove" }'
```

### `200 OK` (Single clear match in Box #3)
```json
{
  "item": { "id": "itm_01J9S", "boxId": "box_5", "name": "Coleman camping stove", "createdAt": "...", "updatedAt": "..." },
  "fromBox": { "id": "box_3", "serialNumber": 3, "label": null, "room": { "id": "rm_1", "name": "Garage" } },
  "toBox":   { "id": "box_5", "serialNumber": 5, "label": "Camping", "room": { "id": "rm_2", "name": "Basement" } }
}
```

### `409 AMBIGUOUS_ITEM_MATCH` (Never guesses — ask user, then retry with `itemId`)
```json
{
  "error": {
    "code": "AMBIGUOUS_ITEM_MATCH",
    "message": "2 items in Box #3 match 'hdmi cable'. Retry with exact itemId.",
    "details": {
      "serialNumber": 3,
      "candidates": [
        { "itemId": "itm_01J9A", "name": "HDMI cable 6ft", "score": 0.91 },
        { "itemId": "itm_01J9B", "name": "HDMI cable 10ft", "score": 0.91 }
      ]
    }
  }
}
```
Follow-up after user clarifies `"the 6ft one"`:
```bash
curl -sS -X POST "https://<project-id>.web.app/api/v1/items/move" \
  -H "Authorization: Bearer $BOXWISE_TOKEN" -H "Content-Type: application/json" \
  -d '{ "itemId": "itm_01J9A", "toSerialNumber": 5 }'
```

### `404 ITEM_NOT_IN_SOURCE_BOX` (Includes cross-box hints) & `404 BOX_SERIAL_NOT_FOUND`
- If nothing in Box `#3` matches `itemQuery` (`>= 0.60`), the API scans the space and returns `404 ITEM_NOT_IN_SOURCE_BOX` with `details.foundInOtherBoxes: [{ itemId, name, serialNumber: 5, roomName: "Basement", score }]`.
- If either `fromSerialNumber` or `toSerialNumber` does not exist, the transaction aborts with `404 BOX_SERIAL_NOT_FOUND`.

## Common Quick Commands

```bash
# Fuzzy search ("Which box are the Diwali lights in?")
curl -sS -H "Authorization: Bearer $BOXWISE_TOKEN" \
  "https://<project-id>.web.app/api/v1/items/search?q=lights+diwli"

# Add a new auto-numbered box to Garage
curl -sS -X POST "https://<project-id>.web.app/api/v1/boxes" \
  -H "Authorization: Bearer $BOXWISE_TOKEN" -H "Content-Type: application/json" \
  -d '{ "roomName": "Garage", "label": "Winter coats" }'
```

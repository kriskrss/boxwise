import { onRequest } from "firebase-functions/v2/https";
import { createApp } from "./app";
import { API_FUNCTION_OPTIONS } from "./config";

export { createApp, getOpenApiDocument, getOpenApiYaml } from "./app";
export { API_FUNCTION_OPTIONS } from "./config";

const app = createApp();

export const api = onRequest(
  {
    ...API_FUNCTION_OPTIONS,
  },
  async (req, res) => {
    const protocol =
      (req.headers["x-forwarded-proto"] as string | undefined)?.split(",")[0]?.trim() ||
      req.protocol ||
      "http";
    const host = req.headers.host || "localhost:5001";
    const url = new URL(req.url || "/", `${protocol}://${host}`);

    const headers = new Headers();
    for (const [key, value] of Object.entries(req.headers)) {
      if (value === undefined) continue;
      if (Array.isArray(value)) {
        for (const entry of value) {
          headers.append(key, entry);
        }
      } else {
        headers.set(key, value);
      }
    }

    const method = req.method.toUpperCase();
    let body: BodyInit | undefined;
    if (method !== "GET" && method !== "HEAD") {
      if (req.rawBody && req.rawBody.length > 0) {
        body = new Uint8Array(req.rawBody);
      } else if (req.body !== undefined && req.body !== null) {
        headers.delete("content-length");
        body =
          typeof req.body === "string" || Buffer.isBuffer(req.body)
            ? (req.body as BodyInit)
            : JSON.stringify(req.body);
      }
    }

    const webReq = new Request(url, {
      method,
      headers,
      body,
    });

    const webRes = await app.fetch(webReq);
    res.status(webRes.status);
    webRes.headers.forEach((val, key) => {
      res.setHeader(key, val);
    });
    const arrayBuf = await webRes.arrayBuffer();
    res.send(Buffer.from(arrayBuf));
  },
);

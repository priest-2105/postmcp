import fs from "fs";
import path from "path";
import type {
  ParsedCollection,
  ParsedEndpoint,
  PostmanCollection,
  PostmanItem,
  PostmanAuth,
  PostmanKeyValue,
  PostmanUrl,
} from "./types.js";

const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB

const SENSITIVE_KEY_PATTERN =
  /^(authorization|auth|token|secret|password|passwd|pwd|api[-_]?key|x-api-key|bearer|access[-_]?token|client[-_]?secret)$/i;

/** Redact values that look like real credentials (not Postman {{variables}}). */
function redactIfSensitive(key: string, value: string): string {
  if (SENSITIVE_KEY_PATTERN.test(key) && !value.includes("{{")) {
    return "[REDACTED]";
  }
  return value;
}

/** Recursively redact sensitive fields from a body example object. */
function redactBody(obj: unknown, depth = 0): unknown {
  if (depth > 10 || obj === null || typeof obj !== "object") return obj;
  if (Array.isArray(obj)) return obj.map((v) => redactBody(v, depth + 1));
  const result: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
    if (SENSITIVE_KEY_PATTERN.test(k) && typeof v === "string" && !v.includes("{{")) {
      result[k] = "[REDACTED]";
    } else {
      result[k] = redactBody(v, depth + 1);
    }
  }
  return result;
}

function resolveUrl(url: PostmanUrl | string): string {
  if (typeof url === "string") return url;
  return url.raw ?? "";
}

function normalizeAuth(auth?: PostmanAuth): string | undefined {
  if (!auth) return undefined;
  return auth.type;
}

function parseHeaders(headers?: PostmanKeyValue[]): Record<string, string> {
  if (!headers) return {};
  return Object.fromEntries(
    headers
      .filter((h) => !h.disabled)
      .map((h) => [h.key, redactIfSensitive(h.key, h.value)])
  );
}

function parseQueryParams(url: PostmanUrl | string): Record<string, string> {
  if (typeof url === "string") return {};
  return Object.fromEntries(
    (url.query ?? [])
      .filter((q) => !q.disabled)
      .map((q) => [q.key, q.value])
  );
}

function buildSchema(obj: unknown, depth = 0): unknown {
  if (depth > 10) return {};
  if (obj === null) return { type: "null" };
  if (Array.isArray(obj)) {
    return { type: "array", items: obj.length > 0 ? buildSchema(obj[0], depth + 1) : {} };
  }
  if (typeof obj === "object") {
    const props: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
      props[k] = buildSchema(v, depth + 1);
    }
    return { type: "object", properties: props };
  }
  return { type: typeof obj };
}

function parseBody(body?: { mode: string; raw?: string; urlencoded?: PostmanKeyValue[]; formdata?: PostmanKeyValue[] }): {
  schema: unknown;
  example: unknown;
} {
  if (!body) return { schema: undefined, example: undefined };

  if (body.mode === "raw" && body.raw) {
    try {
      const parsed = JSON.parse(body.raw);
      return { schema: buildSchema(parsed), example: redactBody(parsed) };
    } catch {
      return { schema: undefined, example: undefined };
    }
  }

  if (body.mode === "urlencoded" && body.urlencoded) {
    const obj = Object.fromEntries(body.urlencoded.map((k) => [k.key, k.value]));
    return { schema: buildSchema(obj), example: redactBody(obj) };
  }

  return { schema: undefined, example: undefined };
}

function flattenItems(
  items: PostmanItem[],
  collectionName: string,
  counter: { n: number },
  auth?: PostmanAuth,
  folder?: string
): ParsedEndpoint[] {
  const endpoints: ParsedEndpoint[] = [];

  for (const item of items) {
    if (item.item) {
      endpoints.push(...flattenItems(item.item, collectionName, counter, auth, item.name));
    } else if (item.request) {
      const req = item.request;
      const effectiveAuth = normalizeAuth(req.auth) ?? normalizeAuth(auth);
      const { schema, example } = parseBody(req.body);
      const headers = parseHeaders(req.header);
      const queryParams = parseQueryParams(req.url);

      const endpoint: ParsedEndpoint = {
        id: `ep_${++counter.n}`,
        name: item.name,
        method: req.method.toUpperCase(),
        path: resolveUrl(req.url),
        collectionName,
      };

      // Only set optional fields if they have meaningful values — avoids null noise
      if (req.description ?? item.description) endpoint.description = req.description ?? item.description;
      if (Object.keys(headers).length > 0) endpoint.headers = headers;
      if (Object.keys(queryParams).length > 0) endpoint.queryParams = queryParams;
      if (schema !== undefined) endpoint.bodySchema = schema;
      if (example !== undefined) endpoint.bodyExample = example;
      if (effectiveAuth) endpoint.auth = effectiveAuth;
      if (folder) endpoint.folder = folder;

      endpoints.push(endpoint);
    }
  }

  return endpoints;
}

export function parsePostmanCollection(filePath: string): ParsedCollection {
  const resolved = path.resolve(filePath);

  const stat = fs.statSync(resolved);
  if (stat.size > MAX_FILE_SIZE_BYTES) {
    throw new Error(`Collection file exceeds 10 MB limit: ${resolved}`);
  }

  const raw = fs.readFileSync(resolved, "utf-8");
  const data: PostmanCollection = JSON.parse(raw);

  if (!data.info?.schema?.includes("v2.1")) {
    throw new Error(
      `Unsupported Postman collection schema: "${data.info?.schema}". Only v2.1 is supported.`
    );
  }

  const baseUrl = data.variable?.find((v) => v.key === "baseUrl")?.value;
  const counter = { n: 0 };

  return {
    name: data.info.name,
    ...(data.info.description ? { description: data.info.description } : {}),
    ...(baseUrl ? { baseUrl } : {}),
    ...(data.auth ? { auth: normalizeAuth(data.auth) } : {}),
    endpoints: flattenItems(data.item, data.info.name, counter, data.auth),
  };
}

export function loadCollections(collectionPaths: string[]): ParsedCollection[] {
  const results: ParsedCollection[] = [];

  for (const p of collectionPaths) {
    if (!fs.existsSync(p)) {
      console.error(`[postmcp] File not found, skipping: ${p}`);
      continue;
    }
    try {
      results.push(parsePostmanCollection(p));
    } catch (err) {
      console.error(`[postmcp] Failed to load "${p}": ${(err as Error).message}`);
    }
  }

  return results;
}

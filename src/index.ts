import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { loadCollections } from "./parser.js";
import {
  listCollections,
  listEndpoints,
  getEndpointDetail,
  searchEndpoints,
  getAuthInfo,
  getBaseUrls,
} from "./tools.js";

const collectionPaths = (process.env.COLLECTION_PATHS ?? "")
  .split(",")
  .map((p) => p.trim())
  .filter(Boolean);

if (collectionPaths.length === 0) {
  console.error("[postmcp] Warning: COLLECTION_PATHS is not set. No collections loaded.");
}

const collections = loadCollections(collectionPaths);
console.error(
  `[postmcp] Loaded ${collections.length} collection(s): ${collections.map((c) => c.name).join(", ") || "none"}`
);

const server = new McpServer({ name: "postmcp", version: "1.0.0" });

/** Compact JSON — no pretty-printing, saves ~35% tokens on large payloads. */
function toJson(value: unknown): string {
  return JSON.stringify(value);
}

function toolResult(text: string) {
  return { content: [{ type: "text" as const, text }] };
}

function errorResult(message: string) {
  return { content: [{ type: "text" as const, text: `Error: ${message}` }], isError: true };
}

// ── list_collections ────────────────────────────────────────────────────────
server.tool(
  "list_collections",
  "List all loaded API collections with name, description, base URL, auth type, and endpoint count.",
  {},
  async () => {
    try {
      return toolResult(toJson(listCollections(collections)));
    } catch (err) {
      return errorResult((err as Error).message);
    }
  }
);

// ── list_endpoints ──────────────────────────────────────────────────────────
server.tool(
  "list_endpoints",
  "List all API endpoints (method, path, name, folder). Optionally filter by collection name. Call get_endpoint_detail for full schema/body info.",
  {
    collection: z.string().max(200).optional().describe("Filter by collection name (partial match, optional)"),
  },
  async ({ collection }) => {
    try {
      return toolResult(toJson(listEndpoints(collections, collection)));
    } catch (err) {
      return errorResult((err as Error).message);
    }
  }
);

// ── get_endpoint_detail ─────────────────────────────────────────────────────
server.tool(
  "get_endpoint_detail",
  "Get full details of a specific endpoint: headers, body schema, body example, auth, query params, and description.",
  {
    method: z.string().max(20).describe("HTTP method (GET, POST, PUT, DELETE, PATCH, etc.)"),
    path: z.string().max(500).describe("Part of the endpoint path to match (e.g. '/users' or 'login')"),
  },
  async ({ method, path }) => {
    try {
      const result = getEndpointDetail(collections, method, path);
      if (!result) {
        return toolResult(`No endpoint found for ${method.toUpperCase()} matching "${path}"`);
      }
      return toolResult(toJson(result));
    } catch (err) {
      return errorResult((err as Error).message);
    }
  }
);

// ── search_endpoints ────────────────────────────────────────────────────────
server.tool(
  "search_endpoints",
  "Search endpoints by keyword across name, path, description, and folder. Returns slim summaries — use get_endpoint_detail for full info.",
  {
    query: z.string().max(200).describe("Search term (e.g. 'create user', 'auth', 'upload')"),
  },
  async ({ query }) => {
    try {
      const result = searchEndpoints(collections, query);
      return toolResult(
        result.length > 0
          ? toJson(result)
          : `No endpoints found matching "${query}"`
      );
    } catch (err) {
      return errorResult((err as Error).message);
    }
  }
);

// ── get_auth_info ───────────────────────────────────────────────────────────
server.tool(
  "get_auth_info",
  "Get authentication scheme for all collections: auth type and any endpoints that override the collection-level auth.",
  {},
  async () => {
    try {
      return toolResult(toJson(getAuthInfo(collections)));
    } catch (err) {
      return errorResult((err as Error).message);
    }
  }
);

// ── get_base_urls ───────────────────────────────────────────────────────────
server.tool(
  "get_base_urls",
  "Get the base URL configured for each loaded collection.",
  {},
  async () => {
    try {
      return toolResult(toJson(getBaseUrls(collections)));
    } catch (err) {
      return errorResult((err as Error).message);
    }
  }
);

// ── Start ───────────────────────────────────────────────────────────────────
const transport = new StdioServerTransport();
await server.connect(transport);

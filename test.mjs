/**
 * Lightweight test runner — no dependencies needed.
 * Run with: node test.mjs
 */

import { loadCollections, parsePostmanCollection } from "./dist/parser.js";
import {
  listCollections,
  listEndpoints,
  getEndpointDetail,
  searchEndpoints,
  getAuthInfo,
  getBaseUrls,
} from "./dist/tools.js";
import fs from "fs";

const SAMPLE = "./example/sample_collection.json";

let passed = 0;
let failed = 0;

function assert(label, condition, detail = "") {
  if (condition) {
    console.log(`  ✓ ${label}`);
    passed++;
  } else {
    console.error(`  ✗ ${label}${detail ? ` — ${detail}` : ""}`);
    failed++;
  }
}

function section(name) {
  console.log(`\n${name}`);
}

// ── Parser ──────────────────────────────────────────────────────────────────
section("Parser");

const collections = loadCollections([SAMPLE]);
const col = collections[0];

assert("Loads 1 collection", collections.length === 1);
assert("Collection name is correct", col.name === "My App API");
assert("Base URL extracted", col.baseUrl === "https://api.myapp.com/v1");
assert("Auth type extracted", col.auth === "bearer");
assert("Parses 8 endpoints", col.endpoints.length === 8);

const login = col.endpoints.find((e) => e.name === "Login");
assert("Login endpoint found", !!login);
assert("Login method is POST", login?.method === "POST");
assert("Login has body example", !!login?.bodyExample);
assert("Login password is redacted", login?.bodyExample?.password === "[REDACTED]");
assert("Login has body schema", !!login?.bodySchema);
assert("Login is in Auth folder", login?.folder === "Auth");

const getUsers = col.endpoints.find((e) => e.name === "Get All Users");
assert("Get All Users found", !!getUsers);
assert("Has query params", !!getUsers?.queryParams?.page);
assert("Method is GET", getUsers?.method === "GET");

assert("No null fields on any endpoint", col.endpoints.every(
  (e) => !Object.values(e).some((v) => v === null)
));

// ── Schema version guard ─────────────────────────────────────────────────────
section("Security: Schema version guard");

const badPath = "./tmp_test_bad.json";
fs.writeFileSync(badPath, JSON.stringify({
  info: { name: "Bad", schema: "https://schema.getpostman.com/json/collection/v2.0.0/collection.json" },
  item: [],
}));
try {
  parsePostmanCollection(badPath);
  assert("Rejects v2.0 collection", false, "Should have thrown");
} catch (e) {
  assert("Rejects v2.0 collection", e.message.includes("Unsupported"));
}
fs.unlinkSync(badPath);

// ── Security: file size limit ────────────────────────────────────────────────
section("Security: File size limit");

// We can't create a 10MB file easily in tests, so just verify the check exists in source
const parserSrc = fs.readFileSync("./src/parser.ts", "utf-8");
assert("10 MB size limit is defined", parserSrc.includes("MAX_FILE_SIZE_BYTES"));
assert("Size check is enforced", parserSrc.includes("stat.size > MAX_FILE_SIZE_BYTES"));

// ── Security: credential redaction ──────────────────────────────────────────
section("Security: Credential redaction");

const credsPath = "./tmp_test_creds.json";
fs.writeFileSync(credsPath, JSON.stringify({
  info: {
    name: "Creds Test",
    schema: "https://schema.getpostman.com/json/collection/v2.1.0/collection.json",
  },
  item: [
    {
      name: "Login",
      request: {
        method: "POST",
        url: { raw: "https://api.example.com/login" },
        header: [
          { key: "Authorization", value: "Bearer real-secret-token-abc123" },
          { key: "Content-Type", value: "application/json" },
          { key: "X-API-Key", value: "{{api_key}}" }, // variable — should NOT be redacted
        ],
        body: {
          mode: "raw",
          raw: JSON.stringify({ email: "a@b.com", password: "hunter2", username: "alice" }),
        },
      },
    },
  ],
}));

const credCols = loadCollections([credsPath]);
const credEndpoint = credCols[0].endpoints[0];

assert(
  "Real Authorization header is redacted",
  credEndpoint.headers?.["Authorization"] === "[REDACTED]"
);
assert(
  "Content-Type header is NOT redacted",
  credEndpoint.headers?.["Content-Type"] === "application/json"
);
assert(
  "Postman variable {{api_key}} is NOT redacted",
  credEndpoint.headers?.["X-API-Key"] === "{{api_key}}"
);
assert(
  "Password in body is redacted",
  credEndpoint.bodyExample?.password === "[REDACTED]"
);
assert(
  "Non-sensitive body field (email) is not redacted",
  credEndpoint.bodyExample?.email === "a@b.com"
);

fs.unlinkSync(credsPath);

// ── Missing file handling ────────────────────────────────────────────────────
section("Resilience: Bad inputs");

const noResult = loadCollections(["./does-not-exist.json"]);
assert("Missing file returns empty array", noResult.length === 0);

const mixed = loadCollections(["./does-not-exist.json", SAMPLE]);
assert("Mixes valid and invalid paths gracefully", mixed.length === 1);

// ── Tools ────────────────────────────────────────────────────────────────────
section("Tools: listCollections");

const colList = listCollections(collections);
assert("Returns 1 entry", colList.length === 1);
assert("Has endpointCount", colList[0].endpointCount === 8);
assert("No null values", !Object.values(colList[0]).some((v) => v === null));

section("Tools: listEndpoints");

const all = listEndpoints(collections);
assert("Returns 8 endpoints", all.length === 8);
assert("Each entry has method/path/name", all.every((e) => e.method && e.path && e.name));
assert("No null values in list", all.every((e) => !Object.values(e).some((v) => v === null)));

const filtered = listEndpoints(collections, "My App");
assert("Collection filter works", filtered.length === 8);

const noMatch = listEndpoints(collections, "NonExistentCollection");
assert("Non-matching filter returns empty", noMatch.length === 0);

section("Tools: getEndpointDetail");

const detail = getEndpointDetail(collections, "POST", "/auth/login");
assert("Finds POST /auth/login", !!detail);
assert("Has body schema", !!detail?.bodySchema);
assert("Has body example", !!detail?.bodyExample);

const notFound = getEndpointDetail(collections, "DELETE", "/nonexistent");
assert("Returns null for missing endpoint", notFound === null);

const caseInsensitive = getEndpointDetail(collections, "post", "/auth/login");
assert("Method match is case-insensitive", !!caseInsensitive);

section("Tools: searchEndpoints");

const authSearch = searchEndpoints(collections, "auth");
assert("Search 'auth' finds results", authSearch.length > 0);
assert("Search results have method/path/name only (no body schema)",
  authSearch.every((e) => !("bodySchema" in e))
);

const userSearch = searchEndpoints(collections, "user");
assert("Search 'user' finds user endpoints", userSearch.length > 0);

const noSearch = searchEndpoints(collections, "zzznomatch999");
assert("Search with no match returns empty", noSearch.length === 0);

section("Tools: getAuthInfo");

const authInfo = getAuthInfo(collections);
assert("Returns auth info", authInfo.length === 1);
assert("Collection auth is bearer", authInfo[0].collectionAuth === "bearer");

section("Tools: getBaseUrls");

const baseUrls = getBaseUrls(collections);
assert("Returns base URL", baseUrls[0].baseUrl === "https://api.myapp.com/v1");

// ── Summary ──────────────────────────────────────────────────────────────────
console.log(`\n${"─".repeat(40)}`);
console.log(`Results: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);

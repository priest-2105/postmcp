import type { ParsedCollection, ParsedEndpoint } from "./types.js";

export function listCollections(collections: ParsedCollection[]) {
  return collections.map((c) => ({
    name: c.name,
    ...(c.description ? { description: c.description } : {}),
    ...(c.baseUrl ? { baseUrl: c.baseUrl } : {}),
    ...(c.auth ? { auth: c.auth } : {}),
    endpointCount: c.endpoints.length,
  }));
}

export function listEndpoints(
  collections: ParsedCollection[],
  collectionName?: string
): { method: string; path: string; name: string; folder?: string; collection: string }[] {
  const targets = collectionName
    ? collections.filter((c) => c.name.toLowerCase().includes(collectionName.toLowerCase()))
    : collections;

  return targets.flatMap((c) =>
    c.endpoints.map((e) => ({
      method: e.method,
      path: e.path,
      name: e.name,
      ...(e.folder ? { folder: e.folder } : {}),
      collection: c.name,
    }))
  );
}

export function getEndpointDetail(
  collections: ParsedCollection[],
  method: string,
  pathQuery: string
): ParsedEndpoint | null {
  for (const c of collections) {
    const match = c.endpoints.find(
      (e) =>
        e.method === method.toUpperCase() &&
        e.path.toLowerCase().includes(pathQuery.toLowerCase())
    );
    if (match) return match;
  }
  return null;
}

/** Search returns slim summaries — Claude calls get_endpoint_detail for full info. */
export function searchEndpoints(
  collections: ParsedCollection[],
  query: string
): { method: string; path: string; name: string; description?: string; folder?: string; collection: string }[] {
  const q = query.toLowerCase();
  const results: { method: string; path: string; name: string; description?: string; folder?: string; collection: string }[] = [];

  for (const c of collections) {
    for (const e of c.endpoints) {
      const searchable = [e.name, e.path, e.description ?? "", e.folder ?? "", e.method]
        .join(" ")
        .toLowerCase();

      if (searchable.includes(q)) {
        results.push({
          method: e.method,
          path: e.path,
          name: e.name,
          ...(e.description ? { description: e.description } : {}),
          ...(e.folder ? { folder: e.folder } : {}),
          collection: c.name,
        });
      }
    }
  }

  return results;
}

export function getAuthInfo(collections: ParsedCollection[]) {
  return collections.map((c) => ({
    collection: c.name,
    collectionAuth: c.auth ?? "none",
    endpointsWithCustomAuth: c.endpoints
      .filter((e) => e.auth && e.auth !== c.auth)
      .map((e) => ({ name: e.name, path: e.path, auth: e.auth })),
  }));
}

export function getBaseUrls(collections: ParsedCollection[]) {
  return collections.map((c) => ({
    collection: c.name,
    baseUrl: c.baseUrl ?? "not set",
  }));
}

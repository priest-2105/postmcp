export function listCollections(collections) {
    return collections.map((c) => ({
        name: c.name,
        ...(c.description ? { description: c.description } : {}),
        ...(c.baseUrl ? { baseUrl: c.baseUrl } : {}),
        ...(c.auth ? { auth: c.auth } : {}),
        endpointCount: c.endpoints.length,
    }));
}
export function listEndpoints(collections, collectionName) {
    const targets = collectionName
        ? collections.filter((c) => c.name.toLowerCase().includes(collectionName.toLowerCase()))
        : collections;
    return targets.flatMap((c) => c.endpoints.map((e) => ({
        method: e.method,
        path: e.path,
        name: e.name,
        ...(e.folder ? { folder: e.folder } : {}),
        collection: c.name,
    })));
}
export function getEndpointDetail(collections, method, pathQuery) {
    for (const c of collections) {
        const match = c.endpoints.find((e) => e.method === method.toUpperCase() &&
            e.path.toLowerCase().includes(pathQuery.toLowerCase()));
        if (match)
            return match;
    }
    return null;
}
/** Search returns slim summaries — Claude calls get_endpoint_detail for full info. */
export function searchEndpoints(collections, query) {
    const q = query.toLowerCase();
    const results = [];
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
export function getAuthInfo(collections) {
    return collections.map((c) => ({
        collection: c.name,
        collectionAuth: c.auth ?? "none",
        endpointsWithCustomAuth: c.endpoints
            .filter((e) => e.auth && e.auth !== c.auth)
            .map((e) => ({ name: e.name, path: e.path, auth: e.auth })),
    }));
}
export function getBaseUrls(collections) {
    return collections.map((c) => ({
        collection: c.name,
        baseUrl: c.baseUrl ?? "not set",
    }));
}

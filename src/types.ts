export interface ParsedEndpoint {
  id: string;
  name: string;
  method: string;
  path: string;
  description?: string;
  headers?: Record<string, string>;
  queryParams?: Record<string, string>;
  bodySchema?: unknown;
  bodyExample?: unknown;
  auth?: string;
  collectionName: string;
  folder?: string;
}

export interface ParsedCollection {
  name: string;
  description?: string;
  baseUrl?: string;
  auth?: string;
  endpoints: ParsedEndpoint[];
}

// Postman v2.1 raw types (minimal)
export interface PostmanCollection {
  info: { name: string; description?: string; schema: string };
  item: PostmanItem[];
  auth?: PostmanAuth;
  variable?: PostmanVariable[];
}

export interface PostmanItem {
  name: string;
  description?: string;
  item?: PostmanItem[]; // folder
  request?: PostmanRequest;
  id?: string;
}

export interface PostmanRequest {
  method: string;
  url: PostmanUrl | string;
  header?: PostmanKeyValue[];
  body?: PostmanBody;
  auth?: PostmanAuth;
  description?: string;
}

export interface PostmanUrl {
  raw: string;
  host?: string[];
  path?: string[];
  query?: PostmanKeyValue[];
  variable?: PostmanKeyValue[];
}

export interface PostmanBody {
  mode: string;
  raw?: string;
  urlencoded?: PostmanKeyValue[];
  formdata?: PostmanKeyValue[];
}

export interface PostmanAuth {
  type: string;
  bearer?: { key: string; value: string }[];
  apikey?: { key: string; value: string }[];
  basic?: { key: string; value: string }[];
}

export interface PostmanKeyValue {
  key: string;
  value: string;
  description?: string;
  disabled?: boolean;
}

export interface PostmanVariable {
  key: string;
  value: string;
}

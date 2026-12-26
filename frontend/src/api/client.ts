export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: { field: string; message: string }[],
  ) {
    super(message);
  }
}

/** Lives in memory only. The login itself is an HTTP-only cookie that scripts cannot read. */
const credentials = { csrfToken: '', organizationId: '' };

export const setCsrfToken = (token: string) => {
  credentials.csrfToken = token;
};
export const setOrganizationId = (id: string) => {
  credentials.organizationId = id;
};

type Query = Record<string, string | number | boolean | null | undefined>;

export function toQuery(query: Query = {}) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) if (value !== undefined && value !== null && value !== '') params.set(key, String(value));
  const text = params.toString();
  return text ? `?${text}` : '';
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const headers: Record<string, string> = {};
  if (credentials.organizationId) headers['X-Organization-Id'] = credentials.organizationId;
  if (method !== 'GET') headers['X-CSRF-Token'] = credentials.csrfToken;
  const isForm = body instanceof FormData;
  if (body !== undefined && !isForm) headers['Content-Type'] = 'application/json';

  let response: Response;
  try {
    response = await fetch(`/api/v1${path}`, { method, headers, credentials: 'same-origin', body: isForm ? body : body === undefined ? undefined : JSON.stringify(body) });
  } catch {
    throw new ApiError(0, 'NETWORK', 'The server cannot be reached. Check your connection and try again.');
  }
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    const error = payload?.error;
    throw new ApiError(response.status, error?.code ?? 'UNKNOWN', error?.message ?? 'The server is not available right now. Try again in a moment.', error?.details);
  }
  return payload.data as T;
}

export const api = {
  get: <T>(path: string, query?: Query) => request<T>('GET', `${path}${toQuery(query)}`),
  post: <T = unknown>(path: string, body: unknown = {}) => request<T>('POST', path, body),
  patch: <T = unknown>(path: string, body: unknown) => request<T>('PATCH', path, body),
  put: <T = unknown>(path: string, body: unknown) => request<T>('PUT', path, body),
  delete: <T = unknown>(path: string, body: unknown = {}) => request<T>('DELETE', path, body),
  upload: <T = unknown>(path: string, file: File, method: 'POST' | 'PUT' = 'POST', fields: Record<string, string> = {}) => {
    const form = new FormData();
    for (const [key, value] of Object.entries(fields)) form.append(key, value);
    form.append('file', file);
    return request<T>(method, path, form);
  },
};

/** Plain links cannot send headers, so the organization goes into the address. The server checks membership either way. */
export const fileUrl = (id: string, inline = false) => `/api/v1/attachments/${id}/download${toQuery({ organizationId: credentials.organizationId, inline: inline || undefined })}`;
export const exportUrl = (query: Query) => `/api/v1/analytics/export${toQuery({ ...query, organizationId: credentials.organizationId })}`;

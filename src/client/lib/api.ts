export class ApiClientError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly details?: Record<string, unknown>;

  constructor(
    status: number,
    code: string,
    message: string,
    details?: Record<string, unknown>
  ) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const method = (options.method || 'GET').toUpperCase();
  const headers = new Headers(options.headers || {});
  if (!(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
    headers.set('X-Requested-With', 'XMLHttpRequest');
  }

  const response = await fetch(path, {
    ...options,
    method,
    headers,
    credentials: 'include',
  });

  const text = await response.text();
  let data: Record<string, unknown> = {};
  if (text) {
    try {
      data = JSON.parse(text) as Record<string, unknown>;
    } catch {
      data = {};
    }
  }

  const errObj = data?.error as
    | { code?: string; message?: string; details?: Record<string, unknown> }
    | undefined;

  if (!response.ok) {
    throw new ApiClientError(
      response.status,
      errObj?.code || 'REQUEST_FAILED',
      errObj?.message || `Request failed with status ${response.status}`,
      errObj?.details
    );
  }
  return data as T;
}

export async function uploadIssueImage(file: File): Promise<{
  url: string;
  mimeType: string;
  storage: string;
}> {
  const form = new FormData();
  form.append('file', file);
  return apiFetch('/api/uploads/image', {
    method: 'POST',
    body: form,
  });
}

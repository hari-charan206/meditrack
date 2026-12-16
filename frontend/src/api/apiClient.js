let accessToken = null;
let refreshHandler = null;
let onUnauthorized = null;
let refreshInFlight = null;

export function setAccessToken(token) {
  accessToken = token;
}
export function getAccessToken() {
  return accessToken;
}

/**
 * AuthContext registers the refresh call so a 401 can be retried once.
 */
export function setRefreshHandler(handler) {
  refreshHandler = handler;
}
export function setUnauthorizedHandler(handler) {
  onUnauthorized = handler;
}
export class ApiError extends Error {
  constructor(message, status, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

async function rawFetch(path, options) {
  const response = await fetch(`/api${path}`, {
    credentials: 'include',
    ...options,
    headers: {
      ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      ...(options.headers || {}),
    },
  });

  const text = await response.text();
  let payload = null;
  try {
    payload = text ? JSON.parse(text) : null;
  } catch {
    payload = { ok: false, error: { message: text.slice(0, 200) } };
  }
  return { response, payload };
}

export async function request(path, { method = 'GET', body, params, signal, skipAuthRetry = false } = {}) {
  // The api modules pass their filter object as { query }, so accept both that
  // wrapper and a plain params object instead of serialising "[object Object]".
  const flatParams =
    params && typeof params === 'object' && !Array.isArray(params) && Object.keys(params).length === 1 &&
    params.query && typeof params.query === 'object'
      ? params.query
      : params;

  const query = flatParams
    ? `?${new URLSearchParams(
        Object.entries(flatParams).filter(([, value]) => value !== undefined && value !== null && value !== ''),
      )}`
    : '';

  const options = {
    method,
    signal,
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  };

  let { response, payload } = await rawFetch(`${path}${query}`, options);

  if (response.status === 401 && refreshHandler && !skipAuthRetry) {
    if (refreshInFlight) {
      try {
        await refreshInFlight;
      } catch {
        /* fall through to the retry below if the refresh itself failed */
      }
    } else {
      refreshInFlight = Promise.resolve(refreshHandler()).finally(() => {
        refreshInFlight = null;
      });
      await refreshInFlight;
    }

    if (getAccessToken()) {
      ({ response, payload } = await rawFetch(`${path}${query}`, options));
    } else {
      onUnauthorized?.();
    }
  }

  if (!response.ok) {
    throw new ApiError(
      payload?.error?.message || `Request failed (${response.status})`,
      response.status,
      payload?.error,
    );
  }

  return payload;
}
export const api = {
  get: (path, params, options) => request(path, { params, ...options }),
  post: (path, body, options) => request(path, { method: 'POST', body, ...options }),
  patch: (path, body, options) => request(path, { method: 'PATCH', body, ...options }),
  put: (path, body, options) => request(path, { method: 'PUT', body, ...options }),
  del: (path, options) => request(path, { method: 'DELETE', ...options }),
};

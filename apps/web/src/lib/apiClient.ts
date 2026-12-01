// Wrapper exposing convenient HTTP verb helpers built on apiRequest
import { apiRequest, ApiClientError } from "@/lib/api/client";

export const apiClient = {
  get: <T>(path: string, options: { signal?: AbortSignal; headers?: Record<string, string> } = {}): Promise<T> =>
    apiRequest<T>(path, { method: "GET", ...options }),
  post: <T = any>(path: string, body?: unknown, options: { signal?: AbortSignal; headers?: Record<string, string> } = {}): Promise<T> =>
    apiRequest<T>(path, { method: "POST", body, ...options }),
  put: <T = any>(path: string, body?: unknown, options: { signal?: AbortSignal; headers?: Record<string, string> } = {}): Promise<T> =>
    apiRequest<T>(path, { method: "PUT", body, ...options }),
  patch: <T = any>(path: string, body?: unknown, options: { signal?: AbortSignal; headers?: Record<string, string> } = {}): Promise<T> =>
    apiRequest<T>(path, { method: "PATCH", body, ...options }),
  delete: <T = any>(path: string, options: { signal?: AbortSignal; headers?: Record<string, string> } = {}): Promise<T> =>
    apiRequest<T>(path, { method: "DELETE", ...options }),
  // Export error class for callers that may need to catch specific errors
  ApiClientError,
};

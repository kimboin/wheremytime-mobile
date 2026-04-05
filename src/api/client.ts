import { env } from "@/config/env";
import { getAuthToken } from "@/auth/storage";

export class MobileApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "MobileApiError";
    this.status = status;
  }
}

async function parseError(response: Response, fallbackMessage: string) {
  const body = (await response.json().catch(() => null)) as
    | { error?: string }
    | null;
  return body?.error ?? fallbackMessage;
}

export const mobileApiClient = {
  async request<T>(
    path: string,
    options: {
      method?: "GET" | "POST" | "PATCH" | "DELETE";
      body?: unknown;
      skipAuth?: boolean;
      fallbackMessage?: string;
    } = {},
  ) {
    const token = options.skipAuth ? null : await getAuthToken();
    const requestUrl = `${env.apiBaseUrl}${path}`;
    const headers = new Headers();
    headers.set("Content-Type", "application/json");
    if (token) {
      headers.set("Authorization", `Bearer ${token}`);
    }

    console.log("[api] request", {
      method: options.method ?? "GET",
      url: requestUrl,
      skipAuth: Boolean(options.skipAuth),
      hasToken: Boolean(token),
    });

    const response = await fetch(requestUrl, {
      method: options.method ?? "GET",
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    });

    console.log("[api] response", {
      method: options.method ?? "GET",
      url: requestUrl,
      status: response.status,
      ok: response.ok,
    });

    if (!response.ok) {
      throw new MobileApiError(
        await parseError(response, options.fallbackMessage ?? "요청에 실패했어요."),
        response.status,
      );
    }

    return (await response.json()) as T;
  },
  get<T>(path: string, fallbackMessage?: string) {
    return this.request<T>(path, { fallbackMessage });
  },
  post<T>(
    path: string,
    body?: unknown,
    fallbackMessage?: string,
    skipAuth?: boolean,
  ) {
    return this.request<T>(path, { method: "POST", body, fallbackMessage, skipAuth });
  },
};

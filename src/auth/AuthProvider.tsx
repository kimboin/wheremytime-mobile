import { createContext, useContext, useEffect, useMemo, useState } from "react";
import type { PropsWithChildren } from "react";
import * as Linking from "expo-linking";
import { mobileApiClient, MobileApiError } from "@/api/client";
import { env } from "@/config/env";
import { clearAuthToken, getAuthToken, saveAuthToken } from "./storage";

type Me = {
  id: string;
  email: string | null;
  nickname: string | null;
  timeZone: string | null;
  createdAt: string;
};

type AuthResponse = {
  ok: true;
  token: string;
  user: {
    id: string;
    email: string | null;
    nickname?: string | null;
    timeZone: string | null;
  };
};

type AuthContextValue = {
  isLoading: boolean;
  isAuthenticated: boolean;
  me: Me | null;
  loginAsTestUser: () => Promise<void>;
  loginWithGoogle: () => Promise<void>;
  loginWithKakao: () => Promise<void>;
  completeSocialLogin: (token: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshMe: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

async function fetchMe() {
  console.log("[auth] fetchMe start");
  return mobileApiClient.get<Me>("/api/user/me", "내 정보를 불러오지 못했어요.");
}

export function AuthProvider({ children }: PropsWithChildren) {
  const [isLoading, setIsLoading] = useState(true);
  const [me, setMe] = useState<Me | null>(null);

  const completeSocialLogin = async (token: string) => {
    await saveAuthToken(token);
    await refreshMe();
  };

  const startSocialLogin = async (provider: "google" | "kakao") => {
    const callbackUrl = Linking.createURL("auth/callback");
    const startUrl = new URL(`/api/auth/${provider}/start`, env.apiBaseUrl);
    startUrl.searchParams.set("mobileRedirectUri", callbackUrl);
    startUrl.searchParams.set(
      "timeZone",
      Intl.DateTimeFormat().resolvedOptions().timeZone ?? "",
    );
    await Linking.openURL(startUrl.toString());
  };

  const refreshMe = async () => {
    try {
      console.log("[auth] refreshMe start");
      const data = await fetchMe();
      console.log("[auth] refreshMe success");
      setMe(data);
    } catch (error) {
      console.error("[auth] refreshMe failed", error);
      if (error instanceof MobileApiError && error.status === 401) {
        await clearAuthToken();
        setMe(null);
        return;
      }
      setMe(null);
    }
  };

  useEffect(() => {
    const bootstrap = async () => {
      try {
        console.log("[auth] bootstrap start");
        const token = await getAuthToken();
        console.log("[auth] bootstrap token loaded", Boolean(token));
        if (!token) {
          setMe(null);
          return;
        }
        await refreshMe();
      } catch (error) {
        console.error("[auth] bootstrap failed", error);
        setMe(null);
      } finally {
        console.log("[auth] bootstrap end");
        setIsLoading(false);
      }
    };

    bootstrap();
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      isLoading,
      isAuthenticated: Boolean(me),
      me,
      loginAsTestUser: async () => {
        console.log("[auth] loginAsTestUser start", {
          apiBaseUrl: env.apiBaseUrl,
          timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone ?? null,
        });
        const response = await mobileApiClient.post<AuthResponse>(
          "/api/auth/test-login",
          {
            timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone ?? null,
          },
          "테스트 로그인에 실패했어요.",
          true,
        );
        console.log("[auth] loginAsTestUser success", {
          userId: response.user.id,
          hasToken: Boolean(response.token),
        });
        await completeSocialLogin(response.token);
      },
      loginWithGoogle: async () => {
        await startSocialLogin("google");
      },
      loginWithKakao: async () => {
        await startSocialLogin("kakao");
      },
      completeSocialLogin,
      logout: async () => {
        try {
          await mobileApiClient.post<{ ok: true }>(
            "/api/auth/logout",
            undefined,
            "로그아웃에 실패했어요.",
          );
        } finally {
          await clearAuthToken();
          setMe(null);
        }
      },
      refreshMe,
    }),
    [completeSocialLogin, isLoading, me],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) {
    throw new Error("useAuth must be used within AuthProvider");
  }
  return value;
}

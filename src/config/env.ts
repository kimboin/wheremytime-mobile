export const env = {
  apiBaseUrl: process.env.EXPO_PUBLIC_API_BASE_URL ?? "http://localhost:4000",
};

console.log("[env] EXPO_PUBLIC_API_BASE_URL =", process.env.EXPO_PUBLIC_API_BASE_URL);
console.log("[env] apiBaseUrl =", env.apiBaseUrl);

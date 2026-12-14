export type Route =
  | { name: "pitch" }
  | { name: "schedule"; token?: string }
  | { name: "confirmed"; token: string }
  | { name: "missing" };

export function parseRoute(pathAndQuery: string): Route {
  const url = new URL(pathAndQuery, "http://laundry101.local");
  const path = url.pathname.replace(/\/+$/, "") || "/";
  if (path === "/") return { name: "pitch" };
  if (path === "/schedule") {
    const token = url.searchParams.get("token")?.trim();
    return token ? { name: "schedule", token } : { name: "schedule" };
  }
  const booked = /^\/booked\/([^/]+)$/.exec(path);
  if (booked?.[1]) return { name: "confirmed", token: decodeURIComponent(booked[1]) };
  return { name: "missing" };
}

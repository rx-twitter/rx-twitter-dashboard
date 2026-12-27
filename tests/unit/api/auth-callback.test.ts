import { beforeEach, describe, expect, it, vi } from "vitest";

const mockLogger = { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() };
vi.mock("@/lib/logger", () => ({ createLogger: () => mockLogger }));

const mockRedis = { get: vi.fn(), del: vi.fn(), setex: vi.fn() };
vi.mock("@/lib/redis", () => ({ redis: mockRedis }));

const mockDiscord = {
  validateAuthorizationCode: vi.fn(),
  getDiscordUser: vi.fn(),
  getDiscordGuilds: vi.fn(),
};
vi.mock("@/lib/discord", () => mockDiscord);

const mockCreateSession = vi.fn();
vi.mock("@/lib/auth", () => ({
  createSession: (...args: unknown[]) => mockCreateSession(...args),
  getSessionCookieAttributes: () => ({ path: "/", httpOnly: true }),
}));
vi.mock("@/lib/crypto", () => ({ encryptToken: (token: string) => `encrypted:${token}` }));

const mockFindUser = vi.fn();
const mockInsertValues = vi.fn();
vi.mock("@/lib/db", () => ({
  db: {
    select: () => ({ from: () => ({ where: () => ({ get: mockFindUser }) }) }),
    insert: () => ({ values: mockInsertValues }),
    update: () => ({ set: () => ({ where: vi.fn() }) }),
  },
}));

const cookies = { set: vi.fn() };

async function callback(query: Record<string, string>): Promise<Response> {
  const { GET } = await import("@/pages/api/auth/discord/callback");
  const url = new URL("http://localhost:4321/api/auth/discord/callback");
  url.search = new URLSearchParams(query).toString();
  return GET({ url, cookies } as never) as Promise<Response>;
}

describe("API: /api/auth/discord/callback", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRedis.get.mockResolvedValue("verifier");
    mockDiscord.validateAuthorizationCode.mockResolvedValue({ accessToken: "at", expiresIn: 60 });
    mockDiscord.getDiscordUser.mockResolvedValue({ id: "1", username: "user", avatar: null });
    mockDiscord.getDiscordGuilds.mockResolvedValue([]);
    mockFindUser.mockResolvedValue(undefined);
    mockCreateSession.mockResolvedValue({ id: "session-id" });
  });

  it("ログインできたら Cookie を設定してダッシュボードへ移る", async () => {
    const response = await callback({ code: "code", state: "state" });

    expect(response.status).toBe(302);
    expect(response.headers.get("Location")).toBe("/dashboard");
    expect(mockDiscord.validateAuthorizationCode).toHaveBeenCalledWith("code", "verifier");
    expect(mockRedis.del).toHaveBeenCalledWith("oauth:state:state");
    expect(cookies.set).toHaveBeenCalledWith("session", "session-id", expect.anything());
  });

  it("ログイン時に Redis へ保存するのはサーバー一覧だけ", async () => {
    await callback({ code: "code", state: "state" });

    const savedKeys = mockRedis.setex.mock.calls.map(([key]) => key);
    expect(savedKeys).toEqual([expect.stringMatching(/^app:user:.+:guilds$/)]);
  });

  it("キャンセルされたらトップページへ戻し、state を消す", async () => {
    const response = await callback({
      error: "access_denied",
      error_description: "The resource owner or authorization server denied the request",
      state: "state",
    });

    expect(response.status).toBe(302);
    expect(response.headers.get("Location")).toBe("/?login=cancelled");
    expect(mockRedis.del).toHaveBeenCalledWith("oauth:state:state");
    expect(cookies.set).not.toHaveBeenCalled();
  });

  it("ほかのエラーは内容を画面に渡さず、ログにだけ残す", async () => {
    const response = await callback({
      error: "server_error",
      error_description: "<script>alert(1)</script>",
      state: "state",
    });

    expect(response.status).toBe(302);
    expect(response.headers.get("Location")).toBe("/?login=failed");
    expect(mockLogger.warn).toHaveBeenCalledWith(expect.any(String), {
      error: "server_error",
      errorDescription: "<script>alert(1)</script>",
    });
  });

  it("エラーに state が付いていなくてもトップページへ戻す", async () => {
    const response = await callback({ error: "access_denied" });

    expect(response.headers.get("Location")).toBe("/?login=cancelled");
    expect(mockRedis.del).not.toHaveBeenCalled();
  });

  it("エラーと code が両方あるときは、ログインさせない", async () => {
    const response = await callback({ error: "access_denied", code: "code", state: "state" });

    expect(response.headers.get("Location")).toBe("/?login=cancelled");
    expect(mockDiscord.validateAuthorizationCode).not.toHaveBeenCalled();
  });

  it.each([{}, { code: "code" }, { state: "state" }] as Record<string, string>[])(
    "code と state が揃わず、エラーでもない %o は 400 を返す",
    async (query) => {
      const response = await callback(query);

      expect(response.status).toBe(400);
      expect(mockDiscord.validateAuthorizationCode).not.toHaveBeenCalled();
    },
  );

  it("state が一致しなければ 400 を返す", async () => {
    mockRedis.get.mockResolvedValue(null);

    const response = await callback({ code: "code", state: "unknown" });

    expect(response.status).toBe(400);
    expect(mockDiscord.validateAuthorizationCode).not.toHaveBeenCalled();
  });
});

import { beforeEach, describe, expect, it, vi } from "vitest";

import { createMockLocals } from "../../helpers";

const mockInvalidateSession = vi.fn();
vi.mock("@/lib/auth", () => ({
  invalidateSession: (...args: unknown[]) => mockInvalidateSession(...args),
}));

const mockRedis = { del: vi.fn() };
vi.mock("@/lib/redis", () => ({ redis: mockRedis }));

const cookies = { delete: vi.fn() };

async function logout(locals: unknown): Promise<Response> {
  const { POST } = await import("@/pages/api/auth/logout");
  return POST({ locals, cookies } as never) as Promise<Response>;
}

describe("API: /api/auth/logout", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("セッションと Cookie を消してトップページへ移る", async () => {
    const locals = createMockLocals();

    const response = await logout(locals);

    expect(response.status).toBe(302);
    expect(response.headers.get("Location")).toBe("/");
    expect(mockInvalidateSession).toHaveBeenCalledWith(locals.session?.id);
    expect(cookies.delete).toHaveBeenCalledWith("session", { path: "/" });
  });

  it("使っていない CSRF トークンのキーには触れない", async () => {
    await logout(createMockLocals());

    expect(mockRedis.del).not.toHaveBeenCalled();
  });

  it("ログインしていなければ 401 を返す", async () => {
    const response = await logout({ user: null, session: null });

    expect(response.status).toBe(401);
    expect(mockInvalidateSession).not.toHaveBeenCalled();
  });
});

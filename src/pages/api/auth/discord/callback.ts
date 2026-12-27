import type { APIRoute } from "astro";
import { eq } from "drizzle-orm";

import { createSession, getSessionCookieAttributes } from "@/lib/auth";
import { encryptToken } from "@/lib/crypto";
import { generateCsrfToken } from "@/lib/csrf";
import { db } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { validateAuthorizationCode, getDiscordUser, getDiscordGuilds } from "@/lib/discord";
import { createLogger } from "@/lib/logger";
import type { LoginResult } from "@/lib/login-notice";
import { redis } from "@/lib/redis";

const logger = createLogger("OAuth:Callback");

function redirectToTop(result: LoginResult): Response {
  return new Response(null, { status: 302, headers: { Location: `/?login=${result}` } });
}

export const GET: APIRoute = async ({ url, cookies }) => {
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const error = url.searchParams.get("error");

  // キャンセルなどで認可されなかった場合、Discord は code の代わりに error を付けて戻す
  if (error) {
    if (state) {
      await redis.del(`oauth:state:${state}`);
    }

    if (error === "access_denied") {
      return redirectToTop("cancelled");
    }

    logger.warn("Authorization was not granted", {
      error,
      errorDescription: url.searchParams.get("error_description"),
    });
    return redirectToTop("failed");
  }

  // stateの検証
  if (!state || !code) {
    return new Response("Invalid request", { status: 400 });
  }

  const stateKey = `oauth:state:${state}`;
  const codeVerifier = await redis.get(stateKey);

  if (!codeVerifier) {
    return new Response("Invalid or expired state", { status: 400 });
  }

  // stateを削除（ワンタイムトークン）
  await redis.del(stateKey);

  try {
    // アクセストークンを取得
    const { accessToken, expiresIn } = await validateAuthorizationCode(code, codeVerifier);

    // ユーザー情報を取得
    const discordUser = await getDiscordUser(accessToken);

    // ユーザーをDB に保存または更新
    const existingUser = await db
      .select()
      .from(users)
      .where(eq(users.discordId, discordUser.id))
      .get();

    let userId: string;

    if (existingUser) {
      // 既存ユーザーの情報を更新
      userId = existingUser.id;
      await db
        .update(users)
        .set({
          username: discordUser.username,
          avatar: discordUser.avatar,
        })
        .where(eq(users.id, userId));
    } else {
      // 新規ユーザーを作成
      userId = crypto.randomUUID();
      await db.insert(users).values({
        id: userId,
        discordId: discordUser.id,
        username: discordUser.username,
        avatar: discordUser.avatar,
      });
    }

    // アクセストークンを暗号化
    const encryptedAccessToken = encryptToken(accessToken);

    // セッションを作成
    const session = await createSession(userId, encryptedAccessToken, expiresIn);

    // ギルド一覧をキャッシュ
    const guilds = await getDiscordGuilds(accessToken);
    await redis.setex(
      `app:user:${userId}:guilds`,
      60 * 60, // 1時間
      JSON.stringify(guilds),
    );

    // CSRFトークンを生成
    await generateCsrfToken(session.id);

    // Cookieをセット
    const isSecure = process.env.NODE_ENV === "production";
    const cookieAttributes = getSessionCookieAttributes(isSecure);
    cookies.set("session", session.id, cookieAttributes);

    // ダッシュボードにリダイレクト
    return new Response(null, {
      status: 302,
      headers: {
        Location: "/dashboard",
      },
    });
  } catch (err) {
    logger.error("Authentication failed", {
      error: err instanceof Error ? err.message : String(err),
      stack: err instanceof Error ? err.stack : undefined,
    });
    return new Response("Authentication failed", { status: 500 });
  }
};

import type { APIRoute } from "astro";

import { invalidateSession } from "@/lib/auth";

export const POST: APIRoute = async ({ locals, cookies }) => {
  if (!locals.session) {
    return new Response("Unauthorized", { status: 401 });
  }

  // セッションを無効化
  await invalidateSession(locals.session.id);

  // Cookieをクリア
  cookies.delete("session", {
    path: "/",
  });

  return new Response(null, {
    status: 302,
    headers: {
      Location: "/",
    },
  });
};

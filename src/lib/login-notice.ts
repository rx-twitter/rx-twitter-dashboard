/** ログインを終えられなかった理由。トップページの `?login=` で受け渡す */
export type LoginResult = "cancelled" | "failed";

/**
 * トップページに出すメッセージを返す。URL の値は画面に出さず、知らない値は無視する
 */
export function getLoginNotice(result: string | null): string | null {
  switch (result) {
    case "cancelled":
      return "ログインをキャンセルしました。";
    case "failed":
      return "ログインに失敗しました。もう一度お試しください。";
    default:
      return null;
  }
}

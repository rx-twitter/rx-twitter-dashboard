import { describe, expect, it } from "vitest";

import { getLoginNotice } from "@/lib/login-notice";

describe("getLoginNotice", () => {
  it("キャンセルされたことを伝える", () => {
    expect(getLoginNotice("cancelled")).toBe("ログインをキャンセルしました。");
  });

  it("失敗したことを伝える", () => {
    expect(getLoginNotice("failed")).toBe("ログインに失敗しました。もう一度お試しください。");
  });

  it.each([null, "", "unknown", "<script>alert(1)</script>", "constructor", "__proto__"])(
    "知らない値 %s では何も出さない",
    (value) => {
      expect(getLoginNotice(value)).toBeNull();
    },
  );
});

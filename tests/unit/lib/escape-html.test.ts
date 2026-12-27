import { describe, expect, it } from "vitest";

import { escapeHtml } from "@/lib/escape-html";

describe("escapeHtml", () => {
  it("記号を含まない文字列は変えない", () => {
    expect(escapeHtml("テスト サーバー 1")).toBe("テスト サーバー 1");
  });

  it("HTML で意味を持つ記号をすべて置き換える", () => {
    expect(escapeHtml(`<b>"A" & 'B'</b>`)).toBe(
      "&lt;b&gt;&quot;A&quot; &amp; &#39;B&#39;&lt;/b&gt;",
    );
  });
});

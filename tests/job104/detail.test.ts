import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { JINA_READER_BASE, Schema104Error } from "../../src/job104/client.js";
import * as detail from "../../src/job104/detail.js";
import { fakeResponse, installFakeFetch, resetJob104State } from "./helpers.js";

function loadTextFixture(name: string): string {
  return fs.readFileSync(path.resolve(import.meta.dirname, "../fixtures", name), "utf-8");
}

beforeEach(() => {
  resetJob104State();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("job104 detail", () => {
  it.each([
    "8u9za",
    " 8u9za ",
    "https://www.104.com.tw/job/8u9za",
    "https://www.104.com.tw/job/8u9za?jobsource=x",
    "www.104.com.tw/job/8u9za/",
  ])("test_parse_job_code %s", (text) => {
    expect(detail.parseJobCode(text)).toBe("8u9za");
  });

  it.each(["", "hello world", "https://www.104.com.tw/company/abc", "8U9ZA!"])(
    "test_parse_job_code_invalid %s",
    (text) => {
      expect(() => detail.parseJobCode(text)).toThrow("職缺代碼");
    },
  );

  it("test_parse_detail_markdown_fixture", () => {
    const res = detail.parseDetailMarkdown(loadTextFixture("detail_jina.md"), "95cpw");
    expect(res.status).toBe("open");
    if (res.status !== "open") throw new Error("expected open");

    expect(res.job_code).toBe("95cpw");
    expect(res.title).toBe("前端工程師 (Angular / TypeScript)");
    expect(res.company).toBe("鉅亨買基金_鉅亨證券投資顧問股份有限公司");
    expect(res.company_code).toBe("cn952e0");
    expect(res.company_url).toBe("https://www.104.com.tw/company/cn952e0");
    expect(res.industry).toBe("證券及期貨業");
    expect(res.posted).toBe("11/16");
    expect(res.description).toContain("負責基金交易平台");
    expect(res.categories).toEqual(["前端工程師", "軟體工程師"]);
    expect(res.salary).toContain("待遇面議");
    expect(res.salary).not.toContain("取得專屬你的薪水報告");
    expect(res.address).toBe("台北市信義區松仁路89號18樓B室 (距捷運象山站約470公尺)");
    expect(res.work_period).toBe("日班：09:00~18:00");
    expect(res.vacation_policy).toBe("週休二日");
    expect(res.remote).toBe("partial");
    expect(res.openings).toBe("1人");
    expect(res.requirements.experience).toBe("3年以上");
    expect(res.requirements.education).toBe("大學、碩士");
    expect(res.requirements.tools).toEqual(["Angular"]);
    expect(res.requirements.skills).toEqual(["軟體程式設計"]);
    expect(res.requirements.other).toBeNull();
    expect(res.welfare.tags).toEqual(["週休二日", "勞保", "年終獎金", "可遠端/在家上班"]);
    expect(res.welfare.text).toContain("優於勞基法的特休天數");
    expect(res.url).toBe("https://www.104.com.tw/job/95cpw");
  });

  it("test_parse_salary_range_and_missing_optional_fields", () => {
    const md = [
      "# Backend Engineer",
      "## 工作內容",
      "Build APIs",
      "### 工作待遇",
      "月薪 50,000~70,000 元",
    ].join("\n\n");
    const res = detail.parseDetailMarkdown(md, "abcd");
    expect(res.status).toBe("open");
    if (res.status !== "open") throw new Error("expected open");
    expect(res.salary).toBe("月薪 50,000~70,000 元");
    expect(res.salary_min).toBe(50000);
    expect(res.salary_max).toBe(70000);
    expect(res.requirements.experience).toBeNull();
    expect(res.welfare.text).toBeNull();
    expect(res.remote).toBe("none");
    expect(res.address).toBeNull();
  });

  it.each([
    "Title: 找不到相關頁面－104 人力銀行\n\nFinal URL: https://www.104.com.tw/error/404\n\n哎呀！找不到頁面...",
    "Title: 工作頁－104人力銀行\n\nURL Source: https://www.104.com.tw/job/zzzzz\n\nMarkdown Content:\n",
    "此工作已關閉，無法應徵",
  ])("test_closed_or_404_markdown %s", (md) => {
    expect(detail.parseDetailMarkdown(md, "zzzzz")).toEqual({
      job_code: "zzzzz",
      status: "not_found",
      message: "職缺不存在或已關閉",
    });
  });

  it("test_schema_changed", () => {
    expect(() => detail.parseDetailMarkdown("<html>unexpected</html>", "abcd")).toThrow(Schema104Error);
  });

  it("test_detail_end_to_end", async () => {
    const calls = installFakeFetch(
      fakeResponse({
        contentType: "text/plain",
        body: loadTextFixture("detail_jina.md"),
      }),
    );
    const out = await detail.detail("https://www.104.com.tw/job/95cpw?x=1");
    expect(calls[0].fullUrl).toBe(`${JINA_READER_BASE}https://www.104.com.tw/job/95cpw`);
    expect(out.status).toBe("open");
  });
});

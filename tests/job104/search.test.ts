import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { JINA_READER_BASE, Schema104Error } from "../../src/job104/client.js";
import * as search from "../../src/job104/search.js";
import {
  fakeResponse,
  installOfflineCodes,
  resetJob104State,
} from "./helpers.js";

function loadTextFixture(name: string): string {
  return fs.readFileSync(path.resolve(import.meta.dirname, "../fixtures", name), "utf-8");
}

beforeEach(() => {
  resetJob104State();
  installOfflineCodes();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("job104 search", () => {
  it("test_build_params_minimal", async () => {
    await expect(search.buildParams({ keyword: "python" })).resolves.toEqual({
      keyword: "python",
      page: 1,
      pagesize: 20,
      order: 15,
    });
  });

  it("test_build_params_full", async () => {
    const p = await search.buildParams({
      keyword: "python",
      page: 2,
      areas: ["台北市", "板橋"],
      remote: "full",
      salary_min: 60000,
      salary_type: "monthly",
      job_categories: ["軟體工程師"],
      job_type: "full_time",
      order: "newest",
    });
    expect(p).toEqual({
      keyword: "python",
      page: 2,
      pagesize: 20,
      order: 16,
      area: "6001001000,6001002003",
      remoteWork: "1",
      scmin: 60000,
      sctp: "M",
      scstrict: 1,
      jobcat: "2007001004",
      ro: 1,
    });
  });

  it("test_yearly_and_partial", async () => {
    const p = await search.buildParams({
      keyword: "x",
      remote: "partial",
      salary_min: 1000000,
      salary_type: "yearly",
      job_type: "part_time",
      order: "salary",
    });
    expect(p.remoteWork).toBe("2");
    expect(p.sctp).toBe("Y");
    expect(p.ro).toBe(2);
    expect(p.order).toBe(13);
  });

  it.each<[Record<string, unknown>, string]>([
    [{ keyword: "" }, "keyword"],
    [{ keyword: "x", page: 0 }, "page"],
    [{ keyword: "x", remote: "hybrid" }, "remote 只接受：full, partial, any"],
    [{ keyword: "x", salary_min: 0 }, "salary_min"],
    [{ keyword: "x", salary_min: 1, salary_type: "daily" }, "salary_type 只接受"],
    [{ keyword: "x", job_type: "intern" }, "job_type 只接受"],
    [{ keyword: "x", order: "hot" }, "order 只接受"],
    [{ keyword: "x", areas: ["火星"] }, "無法辨識的地區"],
  ])("test_build_params_rejects %o", async (kw, msg) => {
    await expect(search.buildParams(kw as unknown as search.SearchOptions)).rejects.toThrow(msg);
  });

  it("test_parse_search_markdown_fixture", () => {
    const out = search.parseSearchMarkdown(loadTextFixture("search_jina.md"));
    expect(out.total).toBe(787);
    expect(out.page).toBe(1);
    expect(out.last_page).toBe(40);
    expect(out.jobs).toHaveLength(4);

    expect(out.jobs[0]).toMatchObject({
      job_code: "8rq8q",
      title: "AI 應用研發工程師_台達研究院(台北/南科)",
      company: "台達電子工業股份有限公司 _DELTA ELECTRONICS INC.",
      company_code: "fn5mtmo",
      area: "台北市內湖區",
      salary: "面議",
      salary_low: 0,
      salary_high: 0,
      remote: "none",
      url: "https://www.104.com.tw/job/8rq8q",
      posted: "11/16",
    });
    expect(out.jobs[0].summary).toContain("Agentic AI");
    expect(out.jobs[1].remote).toBe("partial");
    expect(out.jobs[2]).toMatchObject({
      job_code: "7vxdi",
      salary: "40000~60000",
      salary_low: 40000,
      salary_high: 60000,
    });
    expect(out.jobs[3]).toMatchObject({
      job_code: "92u2t",
      salary: "45000以上",
      salary_low: 45000,
      salary_high: null,
      remote: "partial",
    });
    expect(out.jobs.every((x) => x.summary.length <= search.SUMMARY_LEN + 1)).toBe(true);
  });

  it("test_salary_text", () => {
    expect(search.formatSalary(0, 0)).toBe("面議");
    expect(search.formatSalary(50000, 0)).toBe("50000以上");
    expect(search.formatSalary(40000, 60000)).toBe("40000~60000");
    expect(search.formatSalary(80000, 9999999)).toBe("80000以上"); // 104 用 9999999 表示無上限
  });

  it("test_empty_result", () => {
    const out = search.parseSearchMarkdown("共 0 筆\n\n排序\n\n第 1 頁\n");
    expect(out).toEqual({ total: 0, page: 1, last_page: 0, jobs: [] });
  });

  it("test_schema_changed", () => {
    expect(() => search.parseSearchMarkdown("<html>unexpected</html>")).toThrow(Schema104Error);
  });

  it("test_build_search_page_url", async () => {
    const params = await search.buildParams({ keyword: "python", page: 2, areas: ["台北市"] });
    const pageUrl = new URL(search.buildSearchPageUrl(params));
    expect(pageUrl.origin + pageUrl.pathname).toBe(search.SEARCH_PAGE);
    expect(pageUrl.searchParams.get("keyword")).toBe("python");
    expect(pageUrl.searchParams.get("page")).toBe("2");
    expect(pageUrl.searchParams.get("area")).toBe("6001001000");
    expect(pageUrl.searchParams.get("mode")).toBe("s");
  });

  it("test_search_end_to_end", async () => {
    vi.restoreAllMocks();
    installOfflineCodes((call) => {
      if (call.fullUrl.startsWith(JINA_READER_BASE)) {
        return fakeResponse({ contentType: "text/plain", body: loadTextFixture("search_jina.md") });
      }
      throw new Error(`unexpected: ${call.fullUrl}`);
    });
    const out = await search.search({ keyword: "python" });
    expect(out.total).toBe(787);
    expect(out.jobs).toHaveLength(4);
  });

  it("test_remote_filter_drops_non_remote_ads", async () => {
    vi.restoreAllMocks();
    const calls = installOfflineCodes((call) => {
      if (call.fullUrl.startsWith(JINA_READER_BASE)) {
        return fakeResponse({ contentType: "text/plain", body: loadTextFixture("search_jina.md") });
      }
      throw new Error(`unexpected: ${call.fullUrl}`);
    });
    const out = await search.search({ keyword: "python", remote: "any" });
    const jinaCall = calls.find((c) => c.fullUrl.startsWith(JINA_READER_BASE));
    expect(jinaCall).toBeDefined();
    const targetUrl = new URL(jinaCall!.fullUrl.slice(JINA_READER_BASE.length));
    expect(targetUrl.searchParams.get("remoteWork")).toBe("1,2");
    expect(out.jobs.map((j) => j.job_code)).toEqual(["95cpw", "92u2t"]);
  });
});

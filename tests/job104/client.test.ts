import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as client from "../../src/job104/client.js";
import {
  Blocked104Error,
  Network104Error,
  NotFound104Error,
  Schema104Error,
} from "../../src/job104/client.js";
import { fakeResponse, installFakeFetch, resetJob104State } from "./helpers.js";

const URL = "https://www.104.com.tw/x";

beforeEach(() => {
  resetJob104State();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("job104 client", () => {
  it("test_ok_json", async () => {
    const calls = installFakeFetch(fakeResponse({ jsonData: { a: 1 } }));
    const res = await client.getJson(URL, { k: "v" }, "https://www.104.com.tw/jobs/search/");
    expect(res).toEqual({ a: 1 });
    expect(calls[0].params).toEqual({ k: "v" });
    const h = calls[0].headers;
    expect(h.Referer).toBe("https://www.104.com.tw/jobs/search/");
    expect(h["User-Agent"]).toBe("tw-job-hunter/0.1 (personal research)");
    expect(h.Accept).toBe("application/json, text/plain, */*");
    expect(h["Accept-Language"]).toBe("zh-TW,zh;q=0.9");
    expect(calls[0].signal).toBeInstanceOf(AbortSignal);
  });

  it("test_no_cookie_sent", async () => {
    const calls = installFakeFetch(fakeResponse({ jsonData: {} }));
    await client.getJson(URL);
    expect("Cookie" in calls[0].headers).toBe(false);
    expect(calls[0].credentials).toBe("omit");
  });

  it.each([403, 429])("test_blocked_status %i", async (status) => {
    installFakeFetch(fakeResponse({ status, body: "<html>" }));
    await expect(client.getJson(URL)).rejects.toThrow(Blocked104Error);
    await expect(client.getJson(URL)).rejects.toThrow(String(status));
  });

  it("test_challenge_page_with_200", async () => {
    installFakeFetch(
      fakeResponse({
        status: 200,
        body: "<html><script src='/cdn-cgi/challenge-platform/x'></script></html>",
      }),
    );
    await expect(client.getJson(URL)).rejects.toThrow(Blocked104Error);
  });

  it("test_404", async () => {
    installFakeFetch(
      fakeResponse({
        status: 404,
        jsonData: { error: { code: 11201, message: "職務不存在" } },
      }),
    );
    await expect(client.getJson(URL)).rejects.toThrow(NotFound104Error);
  });

  it("test_5xx", async () => {
    installFakeFetch(fakeResponse({ status: 502, body: "bad gateway" }));
    await expect(client.getJson(URL)).rejects.toThrow(Network104Error);
    await expect(client.getJson(URL)).rejects.toThrow("502");
  });

  it("test_timeout", async () => {
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new DOMException("The operation was aborted due to timeout", "TimeoutError"));
    await expect(client.getJson(URL)).rejects.toThrow(Network104Error);
    await expect(client.getJson(URL)).rejects.toThrow(/Timeout/);
  });

  it("test_non_json_200", async () => {
    installFakeFetch(fakeResponse({ status: 200, body: "<html>maintenance</html>" }));
    await expect(client.getJson(URL)).rejects.toThrow(Schema104Error);
  });

  it("test_throttle_spaces_requests", async () => {
    installFakeFetch(fakeResponse({ jsonData: {} }));
    let now = 100_000;
    const slept: number[] = [];
    client._resetThrottleForTest();
    client._setClockForTest({
      now: () => now,
      sleep: async (ms) => {
        slept.push(ms);
        now += ms;
      },
    });

    await client.getJson(URL);
    now += 300;
    await client.getJson(URL);
    expect(slept).toHaveLength(1);
    expect(slept[0]).toBeCloseTo(700);
  });

  it("test_throttle_serializes_concurrent_calls", async () => {
    installFakeFetch(fakeResponse({ jsonData: {} }));
    let now = 100_000;
    const slept: number[] = [];
    client._resetThrottleForTest();
    client._setClockForTest({
      now: () => now,
      sleep: async (ms) => {
        slept.push(ms);
        now += ms;
      },
    });

    await Promise.all([client.getJson(URL), client.getJson(URL)]);
    expect(slept).toEqual([1000]);
  });

  it("test_get_markdown_calls_jina_with_headers_and_returns_body", async () => {
    const calls = installFakeFetch(
      fakeResponse({
        status: 200,
        contentType: "text/plain; charset=utf-8",
        body: "Title: 104\n\nMarkdown Content:\nhello",
      }),
    );
    const md = await client.getMarkdown("https://www.104.com.tw/job/95cpw", {
      waitForSelector: "h1",
      timeoutSeconds: 20,
    });
    expect(md).toContain("Markdown Content:\nhello");
    expect(calls[0].fullUrl).toBe("https://r.jina.ai/https://www.104.com.tw/job/95cpw");
    expect(calls[0].headers.Accept).toBe("text/plain");
    expect(calls[0].headers["X-No-Cache"]).toBe("true");
    expect(calls[0].headers["X-Wait-For-Selector"]).toBe("h1");
    expect(calls[0].headers["X-Timeout"]).toBe("20");
    expect(calls[0].credentials).toBe("omit");
  });

  it.each([403, 429])("test_get_markdown_blocked_status %i", async (status) => {
    installFakeFetch(fakeResponse({ status, contentType: "text/plain", body: "blocked" }));
    await expect(client.getMarkdown(URL)).rejects.toThrow(Blocked104Error);
  });

  it.each([
    "Title: Just a moment...\nPerforming security verification",
    "為了保護您的帳號安全，這次的瀏覽先暫停囉",
  ])("test_get_markdown_detects_block_page_text %s", async (body) => {
    installFakeFetch(fakeResponse({ status: 200, contentType: "text/plain", body }));
    await expect(client.getMarkdown(URL)).rejects.toThrow(Blocked104Error);
  });

  it("test_get_markdown_404_and_5xx_and_timeout", async () => {
    installFakeFetch(fakeResponse({ status: 404, contentType: "text/plain", body: "not found" }));
    await expect(client.getMarkdown(URL)).rejects.toThrow(NotFound104Error);

    installFakeFetch(fakeResponse({ status: 502, contentType: "text/plain", body: "bad gw" }));
    await expect(client.getMarkdown(URL)).rejects.toThrow(Network104Error);

    vi.spyOn(globalThis, "fetch").mockRejectedValue(new DOMException("aborted", "TimeoutError"));
    await expect(client.getMarkdown(URL)).rejects.toThrow(Network104Error);
  });
});

/**
 * 104 職缺搜尋：使用者選項 -> 104 搜尋頁網址；r.jina.ai Markdown -> 精簡職缺清單。
 */

import { Schema104Error, getMarkdown } from "./client.js";
import { areaCode, jobcatCode } from "./codes.js";

export const SEARCH_PAGE = "https://www.104.com.tw/jobs/search/";

export const REMOTE = { full: "1", partial: "2", any: "1,2" } as const;
export const ORDER = { relevance: 15, newest: 16, salary: 13 } as const;
export const SALARY_TYPE = { monthly: "M", yearly: "Y" } as const;
export const JOB_TYPE = { full_time: 1, part_time: 2 } as const;
export const SUMMARY_LEN = 150;
export const NO_UPPER_LIMIT = 9999999; // 104 用此值表示薪資無上限

export interface SearchOptions {
  keyword: string;
  page?: number;
  areas?: string[] | null;
  remote?: "full" | "partial" | "any" | null;
  salary_min?: number | null;
  salary_type?: "monthly" | "yearly";
  job_categories?: string[] | null;
  job_type?: "full_time" | "part_time" | null;
  order?: "relevance" | "newest" | "salary";
}

export interface SearchJob {
  job_code: string;
  title: string | null;
  company: string | null;
  company_code: string | null;
  area: string | null;
  salary: string;
  salary_low: number | null;
  salary_high: number | null;
  remote: string;
  url: string;
  posted: string | null;
  summary: string;
}

export interface SearchResult {
  total: number | null;
  page: number | null;
  last_page: number | null;
  jobs: SearchJob[];
}

function choice<T>(value: unknown, table: Record<string, T>, label: string): T {
  if (typeof value !== "string" || !Object.hasOwn(table, value)) {
    throw new Error(`${label} 只接受：${Object.keys(table).join(", ")}，收到「${String(value)}」`);
  }
  return table[value];
}

export async function buildParams(options: SearchOptions): Promise<Record<string, string | number>> {
  const {
    keyword,
    page = 1,
    areas = null,
    remote = null,
    salary_min = null,
    salary_type = "monthly",
    job_categories = null,
    job_type = null,
    order = "relevance",
  } = options;

  if (!keyword || !keyword.trim()) {
    throw new Error("keyword 不可為空");
  }
  if (page < 1) {
    throw new Error("page 必須 >= 1");
  }

  const params: Record<string, string | number> = {
    keyword: keyword.trim(),
    page,
    pagesize: 20,
    order: choice(order, ORDER, "order"),
  };

  if (areas && areas.length > 0) {
    const resolved: string[] = [];
    for (const a of areas) {
      resolved.push(await areaCode(a));
    }
    params.area = resolved.join(",");
  }

  if (remote !== null && remote !== undefined) {
    params.remoteWork = choice(remote, REMOTE, "remote");
  }

  if (salary_min !== null && salary_min !== undefined) {
    if (salary_min <= 0) {
      throw new Error("salary_min 必須是正整數");
    }
    params.scmin = salary_min;
    params.sctp = choice(salary_type, SALARY_TYPE, "salary_type");
    params.scstrict = 1;
  }

  if (job_categories && job_categories.length > 0) {
    const resolved: string[] = [];
    for (const c of job_categories) {
      resolved.push(await jobcatCode(c));
    }
    params.jobcat = resolved.join(",");
  }

  if (job_type !== null && job_type !== undefined) {
    params.ro = choice(job_type, JOB_TYPE, "job_type");
  }

  return params;
}

export function formatSalary(low: number, high: number): string {
  if (!low && !high) return "面議";
  if (!high || high >= NO_UPPER_LIMIT) return `${low}以上`;
  return `${low}~${high}`;
}

function clipSummary(desc: string): string {
  const trimmed = desc.trim();
  return trimmed.slice(0, SUMMARY_LEN) + (trimmed.length > SUMMARY_LEN ? "…" : "");
}

function parseSalaryTag(card: string): {
  salary: string;
  salary_low: number | null;
  salary_high: number | null;
} {
  const m = /\[([^\]]+)\]\((https:\/\/www\.104\.com\.tw\/jobs\/search\/\?[^)\s]+)\s*(?:"[^"]*")?\)/.exec(
    card.match(/\[[^\]]+\]\(https:\/\/www\.104\.com\.tw\/jobs\/search\/\?[^)]*(?:sr=18|scmin=|sctp=)[^)]*\)/)?.[0] ?? "",
  );
  if (!m) {
    return { salary: "面議", salary_low: null, salary_high: null };
  }
  const [, label, href] = m;
  const params = new URL(href).searchParams;
  if (params.get("sr") === "18" || label.includes("面議")) {
    return { salary: "面議", salary_low: 0, salary_high: 0 };
  }
  const scmin = params.get("scmin");
  const scmax = params.get("scmax");
  if (scmin && /^\d+$/.test(scmin)) {
    const low = Number(scmin);
    const high = scmax && /^\d+$/.test(scmax) ? Number(scmax) : null;
    return {
      salary: formatSalary(low, high ?? 0),
      salary_low: low,
      salary_high: high,
    };
  }
  return { salary: label.trim(), salary_low: null, salary_high: null };
}

const NOISE_LINE_RE =
  /^(?:儲存|應徵|·|徵才行為活躍|\d+\s*(?:天內|小時前|分鐘前).*|\d{1,2}\/\d{1,2}|共\s*\d+.*)$/;

function extractSummary(card: string): string {
  const lines = card.split(/\r?\n/).map((l) => l.trim());
  let seenMeta = false;
  for (const line of lines) {
    if (!line) continue;
    if (line.includes("www.104.com.tw/jobs/search/?area=")) {
      seenMeta = true;
      continue;
    }
    if (!seenMeta) continue;
    if (line.startsWith("[") || NOISE_LINE_RE.test(line)) continue;
    return clipSummary(line);
  }
  return "";
}

function parseCard(rawCard: string): SearchJob | null {
  const card = rawCard.replace(/\n(?:共\s*\d+\s*筆，\d+\s*頁|前往頁面)[\s\S]*$/, "");
  const titleMatch = /^## \[([^\]]+)\]\((https:\/\/www\.104\.com\.tw\/job\/([0-9a-z]+))[^)]*\)/m.exec(card);
  if (!titleMatch) return null;

  const [, title, , jobCode] = titleMatch;
  const compMatch = /\[([^\]]+)\]\(https:\/\/www\.104\.com\.tw\/company\/([0-9a-z]+)[^)]*\)/s.exec(card);
  const areaMatch = /\[([^\]]+)\]\(https:\/\/www\.104\.com\.tw\/jobs\/search\/\?area=[^)]*\)/.exec(card);
  const postedMatch = /(?:^|\n)(\d{1,2}\/\d{1,2})\s*$/m.exec(card.trim());
  const salaryInfo = parseSalaryTag(card);

  const remote = card.includes("完全遠端")
    ? "full"
    : card.includes("遠端工作") || card.includes("部分遠端") || card.includes("remoteWork=")
      ? "partial"
      : "none";

  return {
    job_code: jobCode,
    title: title.trim() || null,
    company: compMatch ? compMatch[1].trim() : null,
    company_code: compMatch ? compMatch[2] : null,
    area: areaMatch ? areaMatch[1].trim() : null,
    salary: salaryInfo.salary,
    salary_low: salaryInfo.salary_low,
    salary_high: salaryInfo.salary_high,
    remote,
    url: `https://www.104.com.tw/job/${jobCode}`,
    posted: postedMatch ? postedMatch[1] : null,
    summary: extractSummary(card),
  };
}

export function parseSearchMarkdown(markdown: string): SearchResult {
  const totalMatch = /^共\s*([\d,]+)\s*筆$/m.exec(markdown);
  const total = totalMatch ? Number(totalMatch[1].replaceAll(",", "")) : null;

  const pagePair = /第\s*(\d+)\s*\/\s*(\d+)\s*頁/.exec(markdown);
  const singlePage = /^第\s*(\d+)\s*頁$/m.exec(markdown);
  const page = pagePair ? Number(pagePair[1]) : singlePage ? Number(singlePage[1]) : null;
  const last_page = pagePair ? Number(pagePair[2]) : total === 0 ? 0 : null;

  const jobs = markdown
    .split(/(?=^## \[[^\]]+\]\(https:\/\/www\.104\.com\.tw\/job\/)/m)
    .map(parseCard)
    .filter((j): j is SearchJob => j !== null);

  if (jobs.length === 0 && total === null) {
    throw new Schema104Error("搜尋回應缺少總筆數或職缺清單，104 網頁格式可能已改變");
  }

  return { total, page, last_page, jobs };
}

export function buildSearchPageUrl(params: Record<string, string | number>): string {
  const url = new URL(SEARCH_PAGE);
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null) {
      url.searchParams.set(k, String(v));
    }
  }
  url.searchParams.set("mode", "s");
  url.searchParams.set("jobsource", "2018indexpoc");
  url.searchParams.set("asc", "0");
  return url.toString();
}

export async function search(options: SearchOptions): Promise<SearchResult> {
  const params = await buildParams(options);
  const searchUrl = buildSearchPageUrl(params);
  const markdown = await getMarkdown(searchUrl, {
    waitForSelector: 'a[href*="/job/"]',
  });
  const out = parseSearchMarkdown(markdown);
  if (options.remote) {
    // 104 會在結果中塞入不符篩選的置頂廣告職缺，這裡剔除無遠端標記的項目
    out.jobs = out.jobs.filter((j) => j.remote !== "none");
  }
  return out;
}

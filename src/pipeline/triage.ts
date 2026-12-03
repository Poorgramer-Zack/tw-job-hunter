/**
 * 跨平台職缺快篩與去重：統一 104 / Yourator 格式，去除重複、已追蹤及不符規則的職缺。
 */

import { listTracker } from "./tracker.js";

export type JobSource = "104" | "yourator" | "other";

export interface TriageJobInput {
  source?: JobSource | null;
  job_code?: string | null;
  title?: string | null;
  company?: string | null;
  area?: string | null;
  salary?: string | null;
  salary_low?: number | null;
  salary_high?: number | null;
  salary_unit?: "monthly" | "yearly" | "hourly" | null;
  url: string;
  external_url?: string | null;
  summary?: string | null;
}

export interface TriagedJob {
  job_key: string;
  source: JobSource;
  title: string;
  company: string;
  area: string;
  salary: string;
  url: string;
  canonical_url: string;
}

export interface TriageOptions {
  jobs: TriageJobInput[];
  exclude_keywords?: string[] | null;
  exclude_companies?: string[] | null;
  min_monthly_salary?: number | null;
  exclude_negotiable?: boolean;
  skip_tracked?: boolean;
  tracker_path?: string | null;
}

export interface TriageResult {
  kept: TriagedJob[];
  summary: {
    total_input: number;
    kept: number;
    duplicates: number;
    tracked: number;
    excluded: number;
  };
}

function inferSource(job: TriageJobInput): JobSource {
  if (job.source === "104" || job.source === "yourator" || job.source === "other") {
    return job.source;
  }
  const u = job.url.toLowerCase();
  if (u.includes("104.com.tw")) return "104";
  if (u.includes("yourator.co")) return "yourator";
  return "other";
}

function normalizeUrlKey(raw: string): string {
  return raw.trim().replace(/\/+$/, "");
}

function toMonthlyAmount(
  amount: number | null | undefined,
  unit: "monthly" | "yearly" | "hourly" | null | undefined,
): number | null {
  if (amount === null || amount === undefined || !Number.isFinite(amount)) return null;
  if (unit === "yearly") return Math.round(amount / 12);
  if (unit === "hourly") return null;
  return amount;
}

function matchesAny(haystack: string, needles: string[]): boolean {
  if (needles.length === 0) return false;
  const lower = haystack.toLowerCase();
  return needles.some((n) => lower.includes(n));
}

export async function triageJobs(options: TriageOptions): Promise<TriageResult> {
  const excludeKeywords = (options.exclude_keywords ?? [])
    .map((k) => k.trim().toLowerCase())
    .filter(Boolean);
  const excludeCompanies = (options.exclude_companies ?? [])
    .map((c) => c.trim().toLowerCase())
    .filter(Boolean);
  const minSalary = options.min_monthly_salary ?? null;
  const excludeNegotiable = options.exclude_negotiable ?? false;
  const skipTracked = options.skip_tracked ?? true;

  const trackedKeys = new Set<string>();
  const trackedUrls = new Set<string>();
  if (skipTracked) {
    const tracker = await listTracker({ file_path: options.tracker_path });
    for (const entry of tracker.entries) {
      trackedKeys.add(entry.job_key);
      if (entry.url) trackedUrls.add(normalizeUrlKey(entry.url));
    }
  }

  const seenKeys = new Set<string>();
  const seenUrls = new Set<string>();
  const kept: TriagedJob[] = [];
  let duplicates = 0;
  let tracked = 0;
  let excluded = 0;

  for (const raw of options.jobs) {
    const url = (raw.url ?? "").trim();
    const externalUrl = typeof raw.external_url === "string" ? raw.external_url.trim() : "";
    const canonicalUrl = externalUrl || url;
    if (!url) {
      excluded++;
      continue;
    }

    const source = inferSource(raw);
    const code = typeof raw.job_code === "string" ? raw.job_code.trim() : "";
    const jobKey = code ? `${source}:${code}` : normalizeUrlKey(canonicalUrl);
    const normUrl = normalizeUrlKey(url);
    const normCanonical = normalizeUrlKey(canonicalUrl);

    if (
      trackedKeys.has(jobKey) ||
      trackedUrls.has(normUrl) ||
      trackedUrls.has(normCanonical)
    ) {
      tracked++;
      continue;
    }

    if (seenKeys.has(jobKey) || seenUrls.has(normUrl) || seenUrls.has(normCanonical)) {
      duplicates++;
      continue;
    }

    const title = (raw.title ?? "").trim();
    const company = (raw.company ?? "").trim();
    const summary = (raw.summary ?? "").trim();

    if (matchesAny(company, excludeCompanies)) {
      excluded++;
      continue;
    }
    if (matchesAny(`${title}\n${company}\n${summary}`, excludeKeywords)) {
      excluded++;
      continue;
    }

    if (minSalary !== null) {
      const low = toMonthlyAmount(raw.salary_low, raw.salary_unit);
      const high = toMonthlyAmount(raw.salary_high, raw.salary_unit);
      const ceiling = high ?? low;
      if (ceiling === null) {
        if (excludeNegotiable) {
          excluded++;
          continue;
        }
      } else if (ceiling < minSalary) {
        excluded++;
        continue;
      }
    } else if (excludeNegotiable && raw.salary_low === null && raw.salary_high === null) {
      excluded++;
      continue;
    }

    seenKeys.add(jobKey);
    seenUrls.add(normUrl);
    seenUrls.add(normCanonical);

    kept.push({
      job_key: jobKey,
      source,
      title,
      company,
      area: (raw.area ?? "").trim(),
      salary: (raw.salary ?? "").trim(),
      url,
      canonical_url: canonicalUrl,
    });
  }

  return {
    kept,
    summary: {
      total_input: options.jobs.length,
      kept: kept.length,
      duplicates,
      tracked,
      excluded,
    },
  };
}

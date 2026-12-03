import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { upsertTracker } from "../../src/pipeline/tracker.js";
import { triageJobs } from "../../src/pipeline/triage.js";

const tempDirs: string[] = [];

function makeTempTrackerPath(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tjh-triage-"));
  tempDirs.push(dir);
  return path.join(dir, "applications.md");
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe("job triage", () => {
  it("normalizes 104 and yourator jobs, deduplicates by job_key and canonical url", async () => {
    const trackerPath = makeTempTrackerPath();
    const res = await triageJobs({
      tracker_path: trackerPath,
      jobs: [
        {
          source: "104",
          job_code: "8u9za",
          title: "Senior Backend Engineer",
          company: "Acme Corp",
          area: "台北市",
          salary: "月薪 80,000 ~ 100,000 元",
          salary_low: 80000,
          salary_high: 100000,
          url: "https://www.104.com.tw/job/8u9za",
        },
        {
          // duplicate 104 entry (e.g. from split remote + area search)
          source: "104",
          job_code: "8u9za",
          title: "Senior Backend Engineer",
          company: "Acme Corp",
          area: "台北市",
          salary: "月薪 80,000 ~ 100,000 元",
          salary_low: 80000,
          salary_high: 100000,
          url: "https://www.104.com.tw/job/8u9za",
        },
        {
          source: "yourator",
          job_code: "48361",
          title: "Platform Engineer",
          company: "Beta Co",
          area: "臺北市",
          salary: "NT$ 90,000 - 120,000 (月薪)",
          salary_low: 90000,
          salary_high: 120000,
          salary_unit: "monthly",
          url: "https://www.yourator.co/companies/beta/jobs/48361",
          external_url: "https://boards.greenhouse.io/beta/jobs/999",
        },
        {
          // duplicate via same canonical external_url
          source: "yourator",
          job_code: "48362",
          title: "Platform Engineer (Remote)",
          company: "Beta Co",
          area: "臺北市",
          salary: "NT$ 90,000 - 120,000 (月薪)",
          salary_low: 90000,
          salary_high: 120000,
          salary_unit: "monthly",
          url: "https://www.yourator.co/companies/beta/jobs/48362",
          external_url: "https://boards.greenhouse.io/beta/jobs/999",
        },
      ],
    });

    expect(res.summary).toEqual({
      total_input: 4,
      kept: 2,
      duplicates: 2,
      tracked: 0,
      excluded: 0,
    });
    expect(res.kept.map((j) => j.job_key)).toEqual(["104:8u9za", "yourator:48361"]);
    expect(res.kept[1].canonical_url).toBe("https://boards.greenhouse.io/beta/jobs/999");
  });

  it("filters out tracked jobs, excluded keywords/companies, and under-minimum salaries", async () => {
    const trackerPath = makeTempTrackerPath();
    await upsertTracker({
      file_path: trackerPath,
      entries: [
        {
          job_key: "104:seen1",
          company: "Seen Co",
          title: "Backend",
          url: "https://www.104.com.tw/job/seen1",
          status: "skip",
          updated_at: "2026-12-03",
        },
      ],
    });

    const res = await triageJobs({
      tracker_path: trackerPath,
      exclude_keywords: ["實習", "PHP"],
      exclude_companies: ["Bad博弈"],
      min_monthly_salary: 60000,
      jobs: [
        {
          source: "104",
          job_code: "seen1",
          title: "Backend",
          company: "Seen Co",
          url: "https://www.104.com.tw/job/seen1",
        },
        {
          source: "104",
          job_code: "kw1",
          title: "PHP 後端工程師",
          company: "Ok Co",
          salary_low: 70000,
          salary_high: 80000,
          url: "https://www.104.com.tw/job/kw1",
        },
        {
          source: "104",
          job_code: "comp1",
          title: "Node.js 工程師",
          company: "Bad博弈科技",
          salary_low: 90000,
          salary_high: 100000,
          url: "https://www.104.com.tw/job/comp1",
        },
        {
          source: "104",
          job_code: "low1",
          title: "Node.js 工程師",
          company: "LowPay",
          salary_low: 40000,
          salary_high: 55000,
          url: "https://www.104.com.tw/job/low1",
        },
        {
          source: "yourator",
          job_code: "keep1",
          title: "TypeScript 工程師",
          company: "Good Co",
          salary: "NT$ 1,000,000 - 1,200,000 (年薪)",
          salary_low: 1000000,
          salary_high: 1200000,
          salary_unit: "yearly",
          url: "https://www.yourator.co/companies/good/jobs/keep1",
        },
        {
          source: "104",
          job_code: "keep2",
          title: "Staff Engineer",
          company: "Great Co",
          salary: "待遇面議",
          salary_low: null,
          salary_high: null,
          url: "https://www.104.com.tw/job/keep2",
        },
      ],
    });

    expect(res.summary).toEqual({
      total_input: 6,
      kept: 2,
      duplicates: 0,
      tracked: 1,
      excluded: 3,
    });
    expect(res.kept.map((j) => j.job_key)).toEqual(["yourator:keep1", "104:keep2"]);
  });
});

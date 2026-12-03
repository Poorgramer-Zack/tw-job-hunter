import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { listTracker, upsertTracker } from "../../src/pipeline/tracker.js";

const tempDirs: string[] = [];

function makeTempTrackerPath(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tjh-tracker-"));
  tempDirs.push(dir);
  return path.join(dir, "data", "applications.md");
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe("job tracker", () => {
  it("returns empty list when tracker file does not exist", async () => {
    const filePath = makeTempTrackerPath();
    const res = await listTracker({ file_path: filePath });
    expect(res).toEqual({ file_path: filePath, entries: [] });
  });

  it("creates markdown table and upserts entries idempotently by job_key", async () => {
    const filePath = makeTempTrackerPath();

    const first = await upsertTracker({
      file_path: filePath,
      entries: [
        {
          job_key: "104:8u9za",
          company: "Acme Corp | TW",
          title: "Backend Engineer",
          url: "https://www.104.com.tw/job/8u9za",
          status: "evaluated",
          updated_at: "2026-12-03",
          notes: "薪資達標\n待研調",
        },
        {
          job_key: "yourator:48361",
          company: "RideFair",
          title: "Software Engineer",
          url: "https://www.yourator.co/companies/ridefair/jobs/48361",
          status: "new",
          updated_at: "2026-12-03",
        },
      ],
    });

    expect(first.added).toBe(2);
    expect(first.updated).toBe(0);
    expect(first.total).toBe(2);
    expect(fs.existsSync(filePath)).toBe(true);

    const second = await upsertTracker({
      file_path: filePath,
      entries: [
        {
          job_key: "104:8u9za",
          company: "Acme Corp | TW",
          title: "Backend Engineer",
          url: "https://www.104.com.tw/job/8u9za",
          status: "applied",
          updated_at: "2026-12-04",
          notes: "已投遞",
        },
      ],
    });

    expect(second.added).toBe(0);
    expect(second.updated).toBe(1);
    expect(second.total).toBe(2);

    const appliedOnly = await listTracker({ file_path: filePath, status: "applied" });
    expect(appliedOnly.entries).toEqual([
      {
        job_key: "104:8u9za",
        company: "Acme Corp | TW",
        title: "Backend Engineer",
        url: "https://www.104.com.tw/job/8u9za",
        status: "applied",
        updated_at: "2026-12-04",
        notes: "已投遞",
      },
    ]);

    const all = await listTracker({ file_path: filePath });
    expect(all.entries).toHaveLength(2);
  });

  it("rejects empty job_key or invalid status", async () => {
    const filePath = makeTempTrackerPath();

    await expect(
      upsertTracker({
        file_path: filePath,
        entries: [
          {
            job_key: "   ",
            company: "Acme",
            title: "Eng",
            url: "https://example.com/1",
            status: "new",
          },
        ],
      }),
    ).rejects.toThrow("job_key");
  });
});

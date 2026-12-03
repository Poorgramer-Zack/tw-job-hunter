/**
 * 本機求職記帳本（Markdown 表格）：讀寫 data/applications.md，依 job_key 去重更新。
 */

import fs from "node:fs";
import path from "node:path";

export const TRACKER_STATUSES = [
  "new",
  "evaluated",
  "skip",
  "applied",
  "interview",
  "offer",
  "rejected",
] as const;

export type TrackerStatus = (typeof TRACKER_STATUSES)[number];

export interface TrackerEntry {
  job_key: string;
  company: string;
  title: string;
  url: string;
  status: TrackerStatus;
  updated_at: string;
  notes: string;
}

export interface UpsertTrackerEntry {
  job_key: string;
  company: string;
  title: string;
  url: string;
  status: TrackerStatus;
  updated_at?: string;
  notes?: string;
}

export const DEFAULT_TRACKER_PATH = path.join("data", "applications.md");

const HEADER_TITLE = "# 求職進度記帳本 (Applications)";
const TABLE_HEADER = "| job_key | company | title | url | status | updated_at | notes |";
const TABLE_SEPARATOR = "| --- | --- | --- | --- | --- | --- | --- |";
const STATUS_SET = new Set<string>(TRACKER_STATUSES);

export function resolveTrackerPath(filePath?: string | null): string {
  const raw = typeof filePath === "string" && filePath.trim() ? filePath.trim() : DEFAULT_TRACKER_PATH;
  return path.resolve(raw);
}

function cleanText(value: string): string {
  return value.replace(/\r?\n/g, " ").trim();
}

function escapeCell(value: string): string {
  return cleanText(value).replace(/\|/g, "\\|");
}

function unescapeCell(value: string): string {
  return value.replace(/\\\|/g, "|").trim();
}

function splitMarkdownRow(line: string): string[] {
  const trimmed = line.trim();
  const inner = trimmed.replace(/^\|/, "").replace(/\|$/, "");
  const cells: string[] = [];
  let current = "";
  for (let i = 0; i < inner.length; i++) {
    const ch = inner[i];
    if (ch === "\\" && inner[i + 1] === "|") {
      current += "\\|";
      i++;
    } else if (ch === "|") {
      cells.push(unescapeCell(current));
      current = "";
    } else {
      current += ch;
    }
  }
  cells.push(unescapeCell(current));
  return cells;
}

function parseTrackerMarkdown(raw: string): TrackerEntry[] {
  const entries: TrackerEntry[] = [];
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed.startsWith("|")) continue;
    const cells = splitMarkdownRow(trimmed);
    if (cells.length < 7) continue;
    if (cells[0] === "job_key" || /^-+$/.test(cells[0])) continue;
    const status = STATUS_SET.has(cells[4]) ? (cells[4] as TrackerStatus) : "new";
    entries.push({
      job_key: cells[0],
      company: cells[1],
      title: cells[2],
      url: cells[3],
      status,
      updated_at: cells[5],
      notes: cells[6],
    });
  }
  return entries;
}

function renderTrackerMarkdown(entries: TrackerEntry[]): string {
  const rows = entries.map(
    (e) =>
      `| ${escapeCell(e.job_key)} | ${escapeCell(e.company)} | ${escapeCell(e.title)} | ${escapeCell(e.url)} | ${e.status} | ${escapeCell(e.updated_at)} | ${escapeCell(e.notes)} |`,
  );
  return [HEADER_TITLE, "", TABLE_HEADER, TABLE_SEPARATOR, ...rows, ""].join("\n");
}

function todayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

function normalizeEntry(input: UpsertTrackerEntry): TrackerEntry {
  const job_key = typeof input.job_key === "string" ? input.job_key.trim() : "";
  if (!job_key) {
    throw new Error("job_key 不可為空");
  }
  if (!STATUS_SET.has(input.status)) {
    throw new Error(`status 只接受：${TRACKER_STATUSES.join(", ")}，收到「${String(input.status)}」`);
  }
  return {
    job_key,
    company: cleanText(input.company ?? ""),
    title: cleanText(input.title ?? ""),
    url: cleanText(input.url ?? ""),
    status: input.status,
    updated_at: cleanText(input.updated_at?.trim() ? input.updated_at : todayIsoDate()),
    notes: cleanText(input.notes ?? ""),
  };
}

export async function listTracker(options?: {
  file_path?: string | null;
  status?: TrackerStatus | null;
}): Promise<{ file_path: string; entries: TrackerEntry[] }> {
  const resolved = resolveTrackerPath(options?.file_path);
  if (!fs.existsSync(resolved)) {
    return { file_path: resolved, entries: [] };
  }
  const raw = fs.readFileSync(resolved, "utf-8");
  const all = parseTrackerMarkdown(raw);
  const status = options?.status ?? null;
  const entries = status ? all.filter((e) => e.status === status) : all;
  return { file_path: resolved, entries };
}

export async function upsertTracker(input: {
  file_path?: string | null;
  entries: UpsertTrackerEntry[];
}): Promise<{
  file_path: string;
  added: number;
  updated: number;
  total: number;
  entries: TrackerEntry[];
}> {
  const resolved = resolveTrackerPath(input.file_path);
  const normalizedBatch = input.entries.map(normalizeEntry);

  const existing = fs.existsSync(resolved)
    ? parseTrackerMarkdown(fs.readFileSync(resolved, "utf-8"))
    : [];

  const indexByKey = new Map<string, number>();
  for (let i = 0; i < existing.length; i++) {
    indexByKey.set(existing[i].job_key, i);
  }

  let added = 0;
  let updated = 0;
  for (const item of normalizedBatch) {
    const idx = indexByKey.get(item.job_key);
    if (idx !== undefined) {
      existing[idx] = item;
      updated++;
    } else {
      indexByKey.set(item.job_key, existing.length);
      existing.push(item);
      added++;
    }
  }

  fs.mkdirSync(path.dirname(resolved), { recursive: true });
  const tmpPath = `${resolved}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpPath, renderTrackerMarkdown(existing), "utf-8");
  fs.renameSync(tmpPath, resolved);

  return {
    file_path: resolved,
    added,
    updated,
    total: existing.length,
    entries: existing,
  };
}

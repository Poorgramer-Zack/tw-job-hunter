/**
 * 104 職缺詳情：網址或代碼 -> r.jina.ai Markdown -> 完整職缺內容。
 */

import { NotFound104Error, Schema104Error, getMarkdown } from "./client.js";

export const JOB_PAGE = "https://www.104.com.tw/job/{code}";

const CODE_RE = /^[0-9a-z]{4,10}$/;
const URL_RE = /104\.com\.tw\/job\/([0-9a-z]+)/;

export interface JobDetailOpen {
  job_code: string;
  status: "open";
  title: string | null;
  company: string | null;
  company_code: string | null;
  company_url: string | null;
  industry: string | null;
  posted: string | null;
  description: string | null;
  categories: Array<string | null>;
  salary: string | null;
  salary_min: number | null;
  salary_max: number | null;
  salary_type_code: number | null;
  job_type_code: number | null;
  work_type: unknown;
  address: string | null;
  work_period: string | null;
  vacation_policy: string | null;
  remote: string;
  openings: string | null;
  requirements: {
    experience: string | null;
    education: string | null;
    majors: unknown;
    languages: unknown;
    tools: Array<string | null>;
    skills: Array<string | null>;
    certificates: unknown;
    other: string | null;
  };
  welfare: {
    tags: unknown;
    text: string | null;
  };
  url: string;
}

export interface JobDetailNotFound {
  job_code: string;
  status: "not_found";
  message: string;
}

export type JobDetailResult = JobDetailOpen | JobDetailNotFound;

export function parseJobCode(text: string): string {
  const trimmed = (text ?? "").trim();
  const m = URL_RE.exec(trimmed);
  const code = m ? m[1] : trimmed;
  if (!CODE_RE.test(code)) {
    throw new Error(`無法從「${trimmed}」解析出 104 職缺代碼，請傳入職缺網址或代碼（例如 8u9za）`);
  }
  return code;
}

function isNotFoundMarkdown(markdown: string): boolean {
  return (
    markdown.includes("/error/404") ||
    markdown.includes("找不到相關頁面") ||
    markdown.includes("哎呀！找不到頁面") ||
    markdown.includes("此工作已關閉") ||
    markdown.includes("職缺已關閉") ||
    markdown.includes("職務不存在") ||
    /Markdown Content:\s*$/.test(markdown.trim())
  );
}

function parseSections(body: string): Map<string, string> {
  const sections = new Map<string, string>();
  const matches = [...body.matchAll(/^(#{2,3})\s+(.+)$/gm)];
  for (let i = 0; i < matches.length; i += 1) {
    const title = matches[i][2].trim();
    if (title === "聯絡方式" || title === "適合你大展身手的工作") break;
    const start = matches[i].index! + matches[i][0].length;
    const end = i + 1 < matches.length ? matches[i + 1].index! : body.length;
    const content = body.slice(start, end).trim();
    if (content && !sections.has(title)) {
      sections.set(title, content);
    }
  }
  return sections;
}

function extractLinkTexts(text: string | undefined): string[] {
  if (!text) return [];
  return [...text.matchAll(/\[([^\]]+)\]\([^)]+\)/g)].map((m) => m[1].trim()).filter(Boolean);
}

function stripLinks(text: string): string {
  return text.replace(/\[([^\]]*)\]\([^)]+\)/g, "$1").trim();
}

function nonLinkLines(text: string | undefined): string | null {
  if (!text) return null;
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.replace(/\[[^\]]*\]\([^)]+\)/g, "").trim())
    .filter(Boolean);
  return lines.length > 0 ? lines.join("\n") : null;
}

function cleanOptional(text: string | undefined): string | null {
  if (!text) return null;
  const t = text.trim();
  return !t || t === "不拘" || t === "未填寫" ? null : t;
}

function parseSalaryRange(text: string | null): { min: number | null; max: number | null } {
  if (!text) return { min: null, max: null };
  const range = /([\d,]+)\s*~\s*([\d,]+)/.exec(text);
  if (range) {
    return {
      min: Number(range[1].replaceAll(",", "")),
      max: Number(range[2].replaceAll(",", "")),
    };
  }
  const above = /([\d,]+)\s*元以上/.exec(text);
  if (above) {
    return { min: Number(above[1].replaceAll(",", "")), max: null };
  }
  return { min: null, max: null };
}

function parseCategories(text: string | undefined): string[] {
  if (!text) return [];
  return text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(
      (l) =>
        l &&
        l !== "、" &&
        !l.startsWith("*") &&
        !l.startsWith("[") &&
        !/^認識.+職務$/.test(l),
    );
}

export function parseDetailMarkdown(markdown: string, code: string): JobDetailResult {
  if (isNotFoundMarkdown(markdown)) {
    return {
      job_code: code,
      status: "not_found",
      message: "職缺不存在或已關閉",
    };
  }

  const titleMatch = /^#\s+(.+)$/m.exec(markdown);
  const title = titleMatch ? titleMatch[1].trim() : null;
  const afterTitle = titleMatch ? markdown.slice(titleMatch.index!) : markdown;

  if (!title && !afterTitle.includes("## 工作內容")) {
    throw new Schema104Error("詳情回應缺少職缺標題與工作內容，104 網頁格式可能已改變");
  }

  const postedMatch = /(\d{1,2}\/\d{1,2})更新/.exec(afterTitle);
  const compMatch = /\[([^\]]+)\]\(https:\/\/www\.104\.com\.tw\/company\/([0-9a-z]+)[^)]*\)/.exec(afterTitle);
  const sections = parseSections(afterTitle);
  const sec = (name: string) => sections.get(name);

  const salaryText = cleanOptional(nonLinkLines(sec("工作待遇"))?.replace(/\n+/g, " "));
  const salaryRange = parseSalaryRange(salaryText);
  const remoteText = sec("遠端工作") ?? "";
  const remote = remoteText.includes("完全遠端")
    ? "full"
    : remoteText.includes("部分遠端") || remoteText.includes("遠端")
      ? "partial"
      : "none";

  const welfareTags = [
    ...extractLinkTexts(sec("法定項目")),
    ...extractLinkTexts(sec("其他福利")),
  ];
  const welfareText = nonLinkLines(sec("其他福利")) ?? nonLinkLines(sec("法定項目"));

  const companyCode = compMatch ? compMatch[2] : null;
  return {
    job_code: code,
    status: "open",
    title,
    company: compMatch ? compMatch[1].trim() : null,
    company_code: companyCode,
    company_url: companyCode ? `https://www.104.com.tw/company/${companyCode}` : null,
    industry: cleanOptional(sec("產業類別")),
    posted: postedMatch ? postedMatch[1] : null,
    description: cleanOptional(sec("工作內容")),
    categories: parseCategories(sec("職務類別")),
    salary: salaryText,
    salary_min: salaryRange.min,
    salary_max: salaryRange.max,
    salary_type_code: null,
    job_type_code: null,
    work_type: cleanOptional(sec("工作性質")),
    address: cleanOptional(sec("上班地點") ? stripLinks(sec("上班地點")!) : undefined),
    work_period: cleanOptional(sec("上班時段")),
    vacation_policy: cleanOptional(sec("休假制度")),
    remote,
    openings: cleanOptional(sec("需求人數")),
    requirements: {
      experience: cleanOptional(sec("工作經歷")),
      education: cleanOptional(sec("學歷要求")),
      majors: cleanOptional(sec("科系要求")),
      languages: cleanOptional(sec("語文條件")),
      tools: extractLinkTexts(sec("擅長工具")),
      skills: extractLinkTexts(sec("工作技能")),
      certificates: cleanOptional(sec("具備證照")),
      other: cleanOptional(sec("其他條件")),
    },
    welfare: {
      tags: welfareTags,
      text: welfareText,
    },
    url: JOB_PAGE.replace("{code}", code),
  };
}

export async function detail(job: string): Promise<JobDetailResult> {
  const code = parseJobCode(job);
  const jobUrl = JOB_PAGE.replace("{code}", code);
  try {
    const markdown = await getMarkdown(jobUrl, {
      waitForSelector: 'h1, img[src*="404"]',
    });
    return parseDetailMarkdown(markdown, code);
  } catch (err) {
    if (err instanceof NotFound104Error) {
      return { job_code: code, status: "not_found", message: "職缺不存在或已關閉" };
    }
    throw err;
  }
}

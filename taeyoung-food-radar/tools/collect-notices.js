#!/usr/bin/env node

const fs = require("node:fs/promises");
const path = require("node:path");
const crypto = require("node:crypto");

const root = path.resolve(__dirname, "..");
const configPath = path.join(root, "config", "collector-sources.json");
const outputPath = path.join(root, "data", "collected-notices.js");
const logPath = path.join(root, "data", "collector-run-log.json");
const DEFAULT_TIMEOUT_MS = 12000;

main().catch((error) => {
  console.error(`[collector] failed: ${error.message}`);
  process.exitCode = 1;
});

async function main() {
  const config = JSON.parse(await fs.readFile(configPath, "utf8"));
  const freshRun = process.argv.includes("--fresh");
  const existing = freshRun ? { notices: [], runs: [] } : await readExisting();
  const run = { startedAt: new Date().toISOString(), finishedAt: null, sources: [] };
  const collected = [];

  for (const source of config.sources.filter((item) => item.enabled)) {
    const sourceRun = { id: source.id, name: source.name, status: "pending", found: 0, kept: 0, message: "" };
    run.sources.push(sourceRun);
    try {
      const notices = await collectHtml(source);
      sourceRun.found = notices.length;
      const scored = notices.map((notice) => scoreNotice(normalizeNotice(notice, source), config.company));
      const kept = scored.filter((notice) => notice.fitScore >= 35);
      sourceRun.kept = kept.length;
      sourceRun.status = "ok";
      collected.push(...kept);
    } catch (error) {
      sourceRun.status = "error";
      sourceRun.message = error.message;
    }
  }

  run.finishedAt = new Date().toISOString();
  const merged = mergeNotices(existing.notices || [], collected);
  const payload = {
    generatedAt: run.finishedAt,
    summary: summarize(merged),
    notices: merged,
    runs: [run, ...(existing.runs || [])].slice(0, 20)
  };

  await fs.writeFile(outputPath, `window.TAEYOUNG_COLLECTED_NOTICES = ${JSON.stringify(payload, null, 2)};\n`, "utf8");
  await fs.writeFile(logPath, JSON.stringify(payload.runs, null, 2), "utf8");
  console.log(`[collector] saved ${merged.length} notices to ${path.relative(root, outputPath)}`);
  console.log(`[collector] recommended ${payload.summary.recommended}, review ${payload.summary.review}, excluded ${payload.summary.excluded}`);
}

async function collectHtml(source) {
  const html = await fetchText(source.url);
  const anchors = extractAnchors(html, source);
  return anchors
    .filter((item) => item.title.length >= 8)
    .slice(0, 100)
    .map((item) => ({
      title: item.title,
      agency: source.name,
      url: item.url,
      startDate: null,
      endDate: findBestDate(item.title),
      description: item.context || "",
      sourceId: source.id,
      sourceName: source.name
    }));
}

async function fetchText(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), DEFAULT_TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: {
        "User-Agent": "TaeyoungFoodGrantRadar/1.0 (+local)",
        Accept: "text/html,application/json,application/xml;q=0.8,*/*;q=0.6"
      }
    });
    if (!response.ok) throw new Error(`${response.status} ${response.statusText}`);
    const bytes = await response.arrayBuffer();
    return decodeResponse(bytes, response.headers.get("content-type"));
  } finally {
    clearTimeout(timer);
  }
}

function decodeResponse(bytes, contentType) {
  const buffer = Buffer.from(bytes);
  const preview = buffer.toString("latin1", 0, Math.min(buffer.length, 4096));
  const headerCharset = String(contentType || "").match(/charset\s*=\s*([^;]+)/i)?.[1];
  const metaCharset = preview.match(/charset\s*=\s*["']?\s*([a-zA-Z0-9_-]+)/i)?.[1];
  const charset = normalizeCharset(headerCharset || metaCharset || "utf-8");
  try {
    return new TextDecoder(charset).decode(buffer);
  } catch {
    return new TextDecoder("utf-8").decode(buffer);
  }
}

function normalizeCharset(charset) {
  const value = String(charset).trim().toLowerCase();
  if (["euc-kr", "ks_c_5601-1987", "ks_c_5601", "x-windows-949", "windows-949", "cp949"].includes(value)) {
    return "euc-kr";
  }
  return value || "utf-8";
}

function extractAnchors(html, source) {
  const anchors = [];
  const anchorPattern = /<a\b[^>]*href\s*=\s*(["'])(.*?)\1[^>]*>([\s\S]*?)<\/a>/gi;
  let match;
  while ((match = anchorPattern.exec(html))) {
    const href = decodeHtml(match[2]);
    const rawTitle = normalizeSpace(stripTags(match[3]));
    const title = decodeHtml(rawTitle);
    const url = absolutize(href, source.baseUrl || source.url);
    if (!isUsefulLink(title, href, url)) continue;
    anchors.push({ title, url, context: normalizeSpace(title) });
  }
  return dedupeBy(anchors, (item) => `${item.title}|${item.url}`);
}

function isUsefulLink(title, href, url) {
  const lowerHref = String(href).toLowerCase();
  const lowerUrl = String(url).toLowerCase();
  const junkTitles = [
    "바로가기",
    "자세히보기",
    "주메뉴 바로가기",
    "본문 바로가기",
    "로그인",
    "회원가입",
    "개인정보처리방침",
    "사이트맵",
    "english",
    "검색"
  ];
  if (!title || junkTitles.some((junk) => title.toLowerCase().includes(junk.toLowerCase()))) return false;
  if (lowerHref.startsWith("javascript") || lowerHref === "#" || lowerUrl.endsWith("/#")) return false;
  if (lowerUrl.includes("#result_")) return false;
  return true;
}

function scoreNotice(notice, company) {
  const text = `${notice.title} ${notice.description} ${notice.agency}`.toLowerCase();
  const matched = [];
  const excluded = [];
  let score = 20;

  for (const signal of company.coreSignals) {
    if (text.includes(signal.toLowerCase())) {
      matched.push(signal);
      score += signalWeight(signal);
    }
  }

  for (const signal of company.excludeSignals) {
    if (text.includes(signal.toLowerCase())) {
      excluded.push(signal);
      score -= signal === "융자" || signal === "대출" ? 25 : 16;
    }
  }

  if ((text.includes("전남") || text.includes("담양")) && (text.includes("식품") || text.includes("김치"))) score += 14;
  if (text.includes("haccp") || text.includes("인증") || text.includes("위생")) score += 12;
  if (text.includes("보조") || text.includes("지원금") || text.includes("사업화")) score += 8;
  if (text.includes("김치") && text.includes("제조")) score += 12;

  score = Math.max(0, Math.min(100, score));
  return {
    ...notice,
    fitScore: score,
    decision: decisionFor(score, excluded),
    matchedSignals: matched,
    excludeSignals: excluded,
    collectedAt: new Date().toISOString()
  };
}

function signalWeight(signal) {
  const high = ["담양", "전남", "김치", "식품", "제조", "HACCP", "위생", "인증", "시설"];
  const middle = ["소스", "ISO", "ESG", "6차산업", "농촌융복합", "스마트공장", "판로", "마케팅"];
  if (high.includes(signal)) return 10;
  if (middle.includes(signal)) return 7;
  return 4;
}

function decisionFor(score, excluded) {
  if (excluded.includes("융자") || excluded.includes("대출")) return "제외";
  if (score >= 75) return "추천";
  if (score >= 45) return "검토";
  return "제외";
}

function normalizeNotice(notice, source) {
  const title = normalizeSpace(notice.title || "");
  return {
    id: hash(`${source.id}|${title}|${notice.url || ""}`),
    title,
    agency: normalizeSpace(notice.agency || source.name),
    url: notice.url || source.url,
    sourceId: source.id,
    sourceName: source.name,
    startDate: notice.startDate || null,
    endDate: notice.endDate || null,
    description: normalizeSpace(notice.description || "")
  };
}

function mergeNotices(existing, collected) {
  const byId = new Map();
  for (const notice of [...existing, ...collected]) {
    const key = notice.id || hash(`${notice.sourceName}|${notice.title}|${notice.url}`);
    const previous = byId.get(key);
    byId.set(key, {
      ...previous,
      ...notice,
      id: key,
      firstSeenAt: previous?.firstSeenAt || notice.firstSeenAt || notice.collectedAt || new Date().toISOString(),
      collectedAt: notice.collectedAt || previous?.collectedAt || new Date().toISOString()
    });
  }
  return [...byId.values()]
    .filter((notice) => notice.title)
    .sort((a, b) => (b.fitScore || 0) - (a.fitScore || 0) || String(b.collectedAt).localeCompare(String(a.collectedAt)))
    .slice(0, 240);
}

function summarize(notices) {
  return {
    total: notices.length,
    recommended: notices.filter((notice) => notice.decision === "추천").length,
    review: notices.filter((notice) => notice.decision === "검토").length,
    excluded: notices.filter((notice) => notice.decision === "제외").length
  };
}

async function readExisting() {
  try {
    const text = await fs.readFile(outputPath, "utf8");
    const json = text.replace(/^window\.TAEYOUNG_COLLECTED_NOTICES\s*=\s*/, "").replace(/;\s*$/, "");
    return JSON.parse(json);
  } catch {
    return { notices: [], runs: [] };
  }
}

function extractNearbyDates(text) {
  return [...text.matchAll(/20\d{2}[-.년\s]\s?\d{1,2}[-.월\s]\s?\d{1,2}/g)].map((match) => toIsoDate(match[0])).filter(Boolean);
}

function findBestDate(title) {
  const inTitle = extractNearbyDates(title);
  return inTitle[inTitle.length - 1] || null;
}

function toIsoDate(value) {
  if (!value) return null;
  const text = String(value);
  const rangeParts = text.split(/[~～]/);
  const target = rangeParts[rangeParts.length - 1];
  const match = target.match(/(20\d{2})[-.년\s]\s?(\d{1,2})[-.월\s]\s?(\d{1,2})/);
  if (!match) return null;
  return `${match[1]}-${match[2].padStart(2, "0")}-${match[3].padStart(2, "0")}`;
}

function absolutize(href, baseUrl) {
  try {
    return new URL(href, baseUrl).toString();
  } catch {
    return baseUrl;
  }
}

function stripTags(value) {
  return String(value).replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " ");
}

function decodeHtml(value) {
  return String(value)
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

function normalizeSpace(value) {
  return String(value).replace(/\s+/g, " ").trim();
}

function dedupeBy(items, keyFn) {
  const seen = new Set();
  return items.filter((item) => {
    const key = keyFn(item);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function hash(value) {
  return crypto.createHash("sha1").update(value).digest("hex").slice(0, 16);
}

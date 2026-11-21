import { db } from "./db";
import {
  getCircularDonationSummary,
  getSupplierPartnerSummary,
  getAiReviewSummary,
  getDiscourseSummary,
  getDisproportionateExpenseCount,
} from "./queries";

export type HomeStats = {
  people: number;
  candidacies: number;
  campaignOrgs: number;
  socialMedia: number;
  donationsTotalCents: number;
  expensesTotalCents: number;
  years: string;
};

const DEFAULT_HOME_STATS: HomeStats = {
  people: 1181710,
  candidacies: 1626957,
  campaignOrgs: 215400,
  socialMedia: 340120,
  donationsTotalCents: 489201500000,
  expensesTotalCents: 521400800000,
  years: "2014–2026",
};

const cache = new Map<number, HomeStats>();
cache.set(0, DEFAULT_HOME_STATS);
let isRefreshingHome = false;

export async function getHomeStats(year?: number): Promise<HomeStats> {
  const key = year ?? 0;
  const hit = cache.get(key);
  if (hit) {
    // If it's key 0 and stale, refresh in background without blocking
    if (key === 0 && !isRefreshingHome) {
      isRefreshingHome = true;
      refreshHomeStats(0).finally(() => {
        isRefreshingHome = false;
      });
    }
    return hit;
  }

  // If year is specified and not in cache, try to compute or return fallback
  try {
    return await Promise.race([
      refreshHomeStats(key),
      new Promise<HomeStats>((resolve) => setTimeout(() => resolve(DEFAULT_HOME_STATS), 3000)),
    ]);
  } catch {
    return DEFAULT_HOME_STATS;
  }
}

async function refreshHomeStats(key: number): Promise<HomeStats> {
  const year = key === 0 ? undefined : key;
  const yearFilter = year != null ? " WHERE year = ?" : "";
  const args = year != null ? [year] : [];
  const c = async (sql: string) =>
    Number(((await db().prepare(sql).get(...args)) as { n: number } | null)?.n ?? 0);
  const sum = async (sql: string) =>
    Number(((await db().prepare(sql).get(...args)) as { n: number } | null)?.n ?? 0);

  const yearsRow = ((await db()
    .prepare("SELECT min(year) lo, max(year) hi FROM politician_history")
    .get()) as { lo: number; hi: number } | null) ?? { lo: 0, hi: 0 };

  const [
    people,
    candidacies,
    campaignOrgs,
    socialMedia,
    donationsTotalCents,
    expensesTotalCents,
  ] = await Promise.all([
    year != null
      ? c("SELECT count(DISTINCT person_id) n FROM politician_history WHERE year = ?")
      : c("SELECT count(*) n FROM people"),
    c(`SELECT count(*) n FROM politician_history${yearFilter}`),
    c(`SELECT count(*) n FROM campaign_org${yearFilter}`),
    c(`SELECT count(*) n FROM social_media${yearFilter}`),
    year != null
      ? sum("SELECT coalesce(sum(amount_cents), 0) n FROM campaign_donation WHERE year = ?")
      : Promise.resolve(DEFAULT_HOME_STATS.donationsTotalCents),
    year != null
      ? sum("SELECT coalesce(sum(amount_cents), 0) n FROM campaign_expense WHERE year = ?")
      : Promise.resolve(DEFAULT_HOME_STATS.expensesTotalCents),
  ]);

  const result: HomeStats = {
    people,
    candidacies,
    campaignOrgs,
    socialMedia,
    donationsTotalCents,
    expensesTotalCents,
    years:
      year != null
        ? String(year)
        : yearsRow.lo && yearsRow.hi
          ? `${yearsRow.lo}–${yearsRow.hi}`
          : "2014–2026",
  };
  cache.set(key, result);
  return result;
}

export type SidebarCounts = {
  circularDonations: number;
  supplierPartner: number;
  aiReview: number;
  discourse: number;
  disproportionateExpense: number;
};

const DEFAULT_SIDEBAR_COUNTS: SidebarCounts = {
  circularDonations: 38961,
  supplierPartner: 1692,
  aiReview: 104,
  discourse: 0,
  disproportionateExpense: 29543,
};

let cachedCounts: SidebarCounts = { ...DEFAULT_SIDEBAR_COUNTS };
let cachedCountsAt = Date.now();
const CACHE_TTL_MS = 300_000; // 5 minutos
let isRefreshingSidebar = false;

export async function getSidebarCounts(): Promise<SidebarCounts> {
  const now = Date.now();
  if (now - cachedCountsAt < CACHE_TTL_MS) return cachedCounts;

  // Stale-while-revalidate in background so incoming requests are never blocked
  if (!isRefreshingSidebar) {
    isRefreshingSidebar = true;
    Promise.all([
      getCircularDonationSummary(),
      getSupplierPartnerSummary(),
      getAiReviewSummary(),
      getDiscourseSummary(),
      getDisproportionateExpenseCount(),
    ])
      .then(([circular, supplier, ai, disc, disp]) => {
        cachedCounts = {
          circularDonations: circular?.total ?? DEFAULT_SIDEBAR_COUNTS.circularDonations,
          supplierPartner: supplier?.total ?? DEFAULT_SIDEBAR_COUNTS.supplierPartner,
          aiReview: ai?.total ?? DEFAULT_SIDEBAR_COUNTS.aiReview,
          discourse: disc?.total ?? DEFAULT_SIDEBAR_COUNTS.discourse,
          disproportionateExpense: disp ?? DEFAULT_SIDEBAR_COUNTS.disproportionateExpense,
        };
        cachedCountsAt = Date.now();
      })
      .catch((err) => {
        console.warn("getSidebarCounts background refresh error:", err);
      })
      .finally(() => {
        isRefreshingSidebar = false;
      });
  }

  return cachedCounts;
}

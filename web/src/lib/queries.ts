import { db, hasTable } from "./db";
import { digitsOnly, normalizeName } from "./normalize";

export type Provenance = {
  sourceName: string;
  agency: string;
  legalBasis: string | null;
  url: string;
  accessedAt: string;
  sha256: string;
  parserName: string;
  parserVersion: string;
};

const PROVENANCE_JOIN = `
  JOIN parse pa ON pa.id = t.provenance_id
  JOIN collection col ON col.id = pa.collection_id
  JOIN source src ON src.id = col.source_id
`;

const PROVENANCE_COLUMNS = `
  src.name        AS srcSourceName,
  src.agency      AS srcAgency,
  src.legal_basis AS srcLegalBasis,
  col.url         AS srcUrl,
  col.accessed_at AS srcAccessedAt,
  col.payload_sha256 AS srcSha256,
  pa.parser_name  AS srcParserName,
  pa.parser_version AS srcParserVersion
`;

function pickProvenance(row: Record<string, unknown>): Provenance {
  return {
    sourceName: row.srcSourceName as string,
    agency: row.srcAgency as string,
    legalBasis: (row.srcLegalBasis as string) ?? null,
    url: row.srcUrl as string,
    accessedAt: row.srcAccessedAt as string,
    sha256: row.srcSha256 as string,
    parserName: row.srcParserName as string,
    parserVersion: row.srcParserVersion as string,
  };
}

export type SearchResult =
  | {
      kind: "candidato";
      personId: number;
      canonicalName: string;
      cpf: string | null;
      cpfTrusted: boolean;
      candidacyCount: number;
      latestYear: number;
      latestOffice: string | null;
      latestPartyAbbr: string | null;
      latestState: string | null;
      latestResult: string | null;
      photoUrl: string | null;
    }
  | {
      kind: "pessoa_fisica";
      cpf: string;
      canonicalName: string;
    };

const searchCache = new Map<string, { data: SearchResult[]; timestamp: number }>();
const SEARCH_CACHE_TTL = 1000 * 60 * 10; // 10 minutes

export async function searchPeople(rawQuery: string, limit = 25): Promise<SearchResult[]> {
  const query = rawQuery.trim();
  if (query.length < 2) return [];

  const cacheKey = `${query.toLowerCase()}:${limit}`;
  const cached = searchCache.get(cacheKey);
  if (cached && Date.now() - cached.timestamp < SEARCH_CACHE_TTL) {
    return cached.data;
  }

  const digits = digitsOnly(query);
  const looksLikeCpf = digits.length >= 6 && digits.length <= 11;

  // LIMIT in `matches` first; per-row latest-candidacy lookup avoids a full-table window function
  const sql = `
    WITH matches AS (
      SELECT id, canonical_name, cpf, cpf_trusted
      FROM people
      WHERE ${looksLikeCpf ? "cpf LIKE ?" : "canonical_name ILIKE ?"}
      LIMIT ?
    )
    SELECT
      m.id AS personId, m.canonical_name AS canonicalName, m.cpf AS cpf,
      m.cpf_trusted AS cpfTrusted,
      (SELECT count(*) FROM politician_history WHERE person_id = m.id) AS candidacyCount,
      l.year AS latestYear, l.office AS latestOffice,
      l.party_abbr AS latestPartyAbbr, l.state AS latestState, l.result AS latestResult
    FROM matches m
    LEFT JOIN politician_history l ON l.id = (
      SELECT id FROM politician_history
      WHERE person_id = m.id
      ORDER BY year DESC, round DESC
      LIMIT 1
    )
    ORDER BY l.year DESC
  `;
  const words = normalizeName(query).split(/\s+/).filter(Boolean);
  const pattern = looksLikeCpf ? `${digits}%` : `%${words.join("%")}%`;
  const candidateRows = (await db().prepare(sql).all(pattern, limit * 4) as Array<Record<string, unknown>>)
    .slice(0, limit);
  const candidatePhotoUrls = await batchPhotoUrls(candidateRows.map((r) => r.personId as number));
  const candidates: SearchResult[] = candidateRows.map((r) => ({
    kind: "candidato",
    personId: r.personId as number,
    canonicalName: r.canonicalName as string,
    cpf: (r.cpf as string) ?? null,
    cpfTrusted: !!r.cpfTrusted,
    candidacyCount: r.candidacyCount as number,
    latestYear: r.latestYear as number,
    latestOffice: (r.latestOffice as string) ?? null,
    latestPartyAbbr: (r.latestPartyAbbr as string) ?? null,
    latestState: (r.latestState as string) ?? null,
    latestResult: (r.latestResult as string) ?? null,
    photoUrl: candidatePhotoUrls.get(r.personId as number) ?? null,
  }));
  if (candidates.length >= limit) return candidates;

  // Donors/suppliers have no `people` row; names go through FTS5 (LIKE over ~14M rows took 100s+)
  const known = new Set(candidates.map((c) => (c.kind === "candidato" ? c.cpf : null)).filter(Boolean));
  const remaining = limit - candidates.length;
  let personRows: Array<{ cpf: string; name: string | null }>;
  if (looksLikeCpf) {
    const cpfPattern = `${digits}%`;
    personRows = await db().prepare(
        `WITH matches AS (
           SELECT donor_cpf_cnpj AS cpf, donor_name AS name FROM campaign_donation
           WHERE donor_company_id IS NULL AND donor_cpf_cnpj IS NOT NULL AND length(donor_cpf_cnpj) = 11
             AND donor_cpf_cnpj LIKE ?
           UNION
           SELECT supplier_cpf_cnpj AS cpf, supplier_name AS name FROM campaign_expense
           WHERE supplier_company_id IS NULL AND supplier_cpf_cnpj IS NOT NULL AND length(supplier_cpf_cnpj) = 11
             AND supplier_cpf_cnpj LIKE ?
         )
         SELECT cpf, max(name) AS name FROM matches GROUP BY cpf LIMIT ?`
      )
      .all(cpfPattern, cpfPattern, remaining * 2) as typeof personRows;
  } else if (await hasTable("pessoa_fisica_search")) {
    const pattern = `%${normalizeName(query)}%`;
    personRows = await db()
      .prepare("SELECT cpf, name FROM pessoa_fisica_search WHERE name ILIKE ? LIMIT ?")
      .all(pattern, remaining * 2) as typeof personRows;
  } else {
    personRows = [];
  }
  const persons: SearchResult[] = personRows
    .filter((r) => !known.has(r.cpf))
    .slice(0, remaining)
    .map((r) => ({ kind: "pessoa_fisica", cpf: r.cpf, canonicalName: r.name ?? r.cpf }));

  const results = [...candidates, ...persons];
  searchCache.set(cacheKey, { data: results, timestamp: Date.now() });
  if (searchCache.size > 500) {
    const oldest = searchCache.keys().next().value;
    if (oldest) searchCache.delete(oldest);
  }
  return results;
}

export type Person = {
  id: number;
  cpf: string | null;
  cpfTrusted: boolean;
  voterId: string | null;
  canonicalName: string | null;
};

export type Candidacy = {
  id: number;
  year: number;
  electionType: string | null;
  round: number | null;
  office: string | null;
  candidateNumber: string | null;
  partyAbbr: string | null;
  partyName: string | null;
  state: string | null;
  electoralUnit: string | null;
  municipality: string | null;
  candidacyStatus: string | null;
  candidacyStatusDetail: string | null;
  result: string | null;
  ballotName: string | null;
  fullName: string | null;
  birthDate: string | null;
  gender: string | null;
  education: string | null;
  maritalStatus: string | null;
  race: string | null;
  occupation: string | null;
  tseCandidacyId: string | null;
  provenance: Provenance;
};

export type CampaignOrg = {
  id: number;
  cnpj: string;
  year: number;
  office: string | null;
  partyAbbr: string | null;
  state: string | null;
  provenance: Provenance;
};

export type SocialMediaLink = {
  id: number;
  year: number;
  platform: string;
  url: string;
  state: string | null;
  provenance: Provenance;
};

export type DeclaredAsset = {
  id: number;
  year: number;
  assetType: string | null;
  description: string | null;
  valueCents: number;
  sourceUpdatedAt: string | null;
  provenance: Provenance;
};

export type DeclaredAssetsYearSummary = { year: number; totalCents: number; count: number };

export type FinanceSummary = {
  donationsCount: number;
  donationsTotalCents: number;
  expensesCount: number;
  expensesTotalCents: number;
  paymentsTotalCents: number;
  electoralFundTotalCents: number;
  electoralFundCount: number;
};

export type CycleNode = {
  cpfCnpj: string;
  label: string;
  type: "person" | "company";
  personId: number | null;
  photoUrl: string | null;
};

// The rule explanation is the only complete ordered record of cycle members (signal_actor drops some)
const CYCLE_CHAIN_RE = /(\d{11}|\d{14}) \(([^)]*)\)/g;

async function parseCycleChain(explanation: string): Promise<CycleNode[]> {
  const parsed = Array.from(explanation.matchAll(CYCLE_CHAIN_RE)).map(([, cpfCnpj, label]) => ({
    cpfCnpj,
    label: label === "sem nome" ? "sem nome" : label,
    type: (cpfCnpj.length === 14 ? "company" : "person") as "person" | "company",
    personId: null as number | null,
    photoUrl: null as string | null,
  }));
  const cpfs = parsed.filter((n) => n.type === "person").map((n) => n.cpfCnpj);
  if (cpfs.length > 0) {
    const placeholders = cpfs.map(() => "?").join(", ");
    const rows = await db().prepare(`SELECT id, cpf FROM people WHERE cpf IN (${placeholders})`)
      .all(...cpfs) as Array<{ id: number; cpf: string }>;
    const byCpf = new Map(rows.map((r) => [r.cpf, r.id]));
    for (const n of parsed) n.personId = byCpf.get(n.cpfCnpj) ?? null;
    const photoUrls = await batchPhotoUrls(parsed.map((n) => n.personId).filter((id): id is number => id != null));
    for (const n of parsed) if (n.personId != null) n.photoUrl = photoUrls.get(n.personId) ?? null;
  }
  return parsed;
}

// Per-edge amounts aren't stored on the signal; re-derive them from donations/expenses
export async function getCycleEdgeAmounts(nodes: CycleNode[]): Promise<number[]> {
  const n = nodes.length;
  if (n < 2) return [];
  const donationSql =
    `SELECT coalesce(sum(d.amount_cents), 0) AS total
     FROM campaign_donation d JOIN campaign_org co ON co.id = d.campaign_org_id
     JOIN people p ON p.id = co.person_id
     WHERE d.donor_cpf_cnpj = ? AND p.cpf = ?`;
  const expenseSql =
    `SELECT coalesce(sum(e.amount_cents), 0) AS total
     FROM campaign_expense e JOIN campaign_org co ON co.id = e.campaign_org_id
     JOIN people p ON p.id = co.person_id
     WHERE p.cpf = ? AND e.supplier_cpf_cnpj = ?`;
  return await Promise.all(
    nodes.map(async (from, i) => {
      const to = nodes[(i + 1) % n];
      const donationRow = (await db().prepare(donationSql).get(from.cpfCnpj, to.cpfCnpj)) as { total: number } | null;
      const expenseRow = (await db().prepare(expenseSql).get(from.cpfCnpj, to.cpfCnpj)) as { total: number } | null;
      return Number(donationRow?.total ?? 0) + Number(expenseRow?.total ?? 0);
    })
  );
}

export type Signal = {
  id: number;
  type: string;
  severity: "low" | "medium" | "high";
  explanation: string;
  role: string;
  rule: string;
  ruleVersion: string;
  expense: {
    id: number;
    description: string | null;
    amountCents: number;
    year: number;
    supplierName: string | null;
  } | null;
  graphIds: string[] | null;
  cycleNodes: CycleNode[] | null;
  cycleAmountCents: number | null;
  cyclePathLength: number | null;
  aiReview: AiReviewBrief | null;
};

export type PersonHeader = {
  person: Person;
  latestCandidacy: { year: number; office: string | null; partyAbbr: string | null; state: string | null } | null;
  candidacyCount: number;
  signalsCount: number;
  provenance: Provenance | null;
};

export async function getPersonHeader(personId: number): Promise<PersonHeader | null> {
  const person = await db().prepare(
      `SELECT id, cpf, cpf_trusted AS cpfTrusted, voter_id AS voterId, canonical_name AS canonicalName
       FROM people WHERE id = ?`
    )
    .get(personId) as
    | { id: number; cpf: string | null; cpfTrusted: number; voterId: string | null; canonicalName: string | null }
    | undefined;
  if (!person) return null;

  const latest = await db().prepare(
      `SELECT t.year, t.office, t.party_abbr AS partyAbbr, t.state, ${PROVENANCE_COLUMNS}
       FROM politician_history t
       ${PROVENANCE_JOIN}
       WHERE t.person_id = ?
       ORDER BY t.year DESC, t.round DESC LIMIT 1`
    )
    .get(personId) as (Record<string, unknown> & { year: number; office: string | null; partyAbbr: string | null; state: string | null }) | undefined;

  const candidacyCount = (
    await db().prepare("SELECT count(*) AS n FROM politician_history WHERE person_id = ?").get(personId) as { n: number }
  ).n;
  const signalsCount = (
    await db().prepare("SELECT count(DISTINCT signal_id) AS n FROM signal_actor WHERE type = 'person' AND actor_id = ?")
      .get(personId) as { n: number }
  ).n;

  return {
    person: {
      id: person.id,
      cpf: person.cpf,
      cpfTrusted: !!person.cpfTrusted,
      voterId: person.voterId,
      canonicalName: person.canonicalName,
    },
    latestCandidacy: latest ? { year: latest.year, office: latest.office, partyAbbr: latest.partyAbbr, state: latest.state } : null,
    candidacyCount,
    signalsCount,
    provenance: latest ? pickProvenance(latest) : null,
  };
}

export async function getPersonPhotoUrl(personId: number): Promise<string | null> {
  if (!await hasTable("candidate_photo")) return null;
  const row = await db().prepare(`SELECT photo_url AS photoUrl FROM candidate_photo WHERE person_id = ? ORDER BY year DESC LIMIT 1`)
    .get(personId) as { photoUrl: string } | undefined;
  return row?.photoUrl ?? null;
}

export async function getPersonPhotoProvenance(personId: number): Promise<Provenance | null> {
  if (!await hasTable("candidate_photo")) return null;
  const row = await db().prepare(
      `SELECT ${PROVENANCE_COLUMNS} FROM candidate_photo t ${PROVENANCE_JOIN}
       WHERE t.person_id = ? ORDER BY t.year DESC LIMIT 1`
    )
    .get(personId) as Record<string, unknown> | undefined;
  return row ? pickProvenance(row) : null;
}

function chunkArray<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

async function batchPhotoUrls(personIds: number[]): Promise<Map<number, string>> {
  const out = new Map<number, string>();
  const ids = [...new Set(personIds)];
  if (ids.length === 0 || !await hasTable("candidate_photo")) return out;
  for (const chunk of chunkArray(ids, 200)) {
    const placeholders = chunk.map(() => "?").join(", ");
    const rows = await db().prepare(
        `SELECT DISTINCT ON (person_id) person_id AS personId, photo_url AS photoUrl, year
         FROM candidate_photo WHERE person_id IN (${placeholders}) ORDER BY person_id, year DESC`
      )
      .all(...chunk) as Array<{ personId: number; photoUrl: string; year: number }>;
    for (const r of rows) out.set(r.personId, r.photoUrl);
  }
  return out;
}

export async function getPersonCandidacies(personId: number): Promise<Candidacy[]> {
  const rows = await db().prepare(
      `SELECT t.id, t.year, t.election_type AS electionType, t.round,
              t.office, t.candidate_number AS candidateNumber,
              t.party_abbr AS partyAbbr, t.party_name AS partyName, t.state,
              t.electoral_unit AS electoralUnit, t.municipality,
              t.candidacy_status AS candidacyStatus,
              t.candidacy_status_detail AS candidacyStatusDetail,
              t.result, t.ballot_name AS ballotName, t.full_name AS fullName,
              t.birth_date AS birthDate, t.gender, t.education,
              t.marital_status AS maritalStatus, t.race, t.occupation,
              t.tse_candidacy_id AS tseCandidacyId,
              ${PROVENANCE_COLUMNS}
       FROM politician_history t
       ${PROVENANCE_JOIN}
       WHERE t.person_id = ?
       ORDER BY t.year DESC, t.round DESC`
    )
    .all(personId) as Array<Record<string, unknown>>;

  return rows.map((r) => ({
    id: r.id as number,
    year: r.year as number,
    electionType: (r.electionType as string) ?? null,
    round: (r.round as number) ?? null,
    office: (r.office as string) ?? null,
    candidateNumber: (r.candidateNumber as string) ?? null,
    partyAbbr: (r.partyAbbr as string) ?? null,
    partyName: (r.partyName as string) ?? null,
    state: (r.state as string) ?? null,
    electoralUnit: (r.electoralUnit as string) ?? null,
    municipality: (r.municipality as string) ?? null,
    candidacyStatus: (r.candidacyStatus as string) ?? null,
    candidacyStatusDetail: (r.candidacyStatusDetail as string) ?? null,
    result: (r.result as string) ?? null,
    ballotName: (r.ballotName as string) ?? null,
    fullName: (r.fullName as string) ?? null,
    birthDate: (r.birthDate as string) ?? null,
    gender: (r.gender as string) ?? null,
    education: (r.education as string) ?? null,
    maritalStatus: (r.maritalStatus as string) ?? null,
    race: (r.race as string) ?? null,
    occupation: (r.occupation as string) ?? null,
    tseCandidacyId: (r.tseCandidacyId as string) ?? null,
    provenance: pickProvenance(r),
  }));
}

export async function getPersonCampaignOrgs(personId: number): Promise<CampaignOrg[]> {
  const rows = await db().prepare(
      `SELECT t.id, t.cnpj, t.year, t.office, t.party_abbr AS partyAbbr, t.state,
              ${PROVENANCE_COLUMNS}
       FROM campaign_org t
       ${PROVENANCE_JOIN}
       WHERE t.person_id = ?
       ORDER BY t.year DESC`
    )
    .all(personId) as Array<Record<string, unknown>>;

  return rows.map((r) => ({
    id: r.id as number,
    cnpj: r.cnpj as string,
    year: r.year as number,
    office: (r.office as string) ?? null,
    partyAbbr: (r.partyAbbr as string) ?? null,
    state: (r.state as string) ?? null,
    provenance: pickProvenance(r),
  }));
}

export async function getPersonSocialMedia(personId: number): Promise<SocialMediaLink[]> {
  const rows = await db().prepare(
      `SELECT t.id, t.year, t.platform, t.url, t.state,
              ${PROVENANCE_COLUMNS}
       FROM social_media t
       ${PROVENANCE_JOIN}
       WHERE t.person_id = ?
       ORDER BY t.year DESC, t.platform`
    )
    .all(personId) as Array<Record<string, unknown>>;

  return rows.map((r) => ({
    id: r.id as number,
    year: r.year as number,
    platform: r.platform as string,
    url: r.url as string,
    state: (r.state as string) ?? null,
    provenance: pickProvenance(r),
  }));
}

type PersonAssetsResult = { declaredAssets: DeclaredAsset[]; declaredAssetsByYear: DeclaredAssetsYearSummary[] };
const personAssetsCache = new Map<number, { data: PersonAssetsResult; timestamp: number }>();
const PERSON_ASSETS_TTL = 1000 * 60 * 60; // 1 hour

export async function getPersonAssets(
  personId: number
): Promise<PersonAssetsResult> {
  const cached = personAssetsCache.get(personId);
  const now = Date.now();
  if (cached && now - cached.timestamp < PERSON_ASSETS_TTL) {
    return cached.data;
  }

  const rows = await db().prepare(
      `SELECT t.id, t.year, t.asset_type AS assetType, t.description,
              t.value_cents AS valueCents, t.source_updated_at AS sourceUpdatedAt,
              ${PROVENANCE_COLUMNS}
       FROM declared_assets t
       ${PROVENANCE_JOIN}
       WHERE t.person_id = ?
       ORDER BY t.year DESC, t.value_cents DESC`
    )
    .all(personId) as Array<Record<string, unknown>>;

  const result: PersonAssetsResult = {
    declaredAssets: rows.map((r) => ({
      id: r.id as number,
      year: r.year as number,
      assetType: (r.assetType as string) ?? null,
      description: (r.description as string) ?? null,
      valueCents: (r.valueCents as number) ?? 0,
      sourceUpdatedAt: (r.sourceUpdatedAt as string) ?? null,
      provenance: pickProvenance(r),
    })),
    declaredAssetsByYear: Object.values(
      rows.reduce<Record<number, DeclaredAssetsYearSummary>>((acc, r) => {
        const y = r.year as number;
        const cents = (r.valueCents as number) ?? 0;
        acc[y] ??= { year: y, totalCents: 0, count: 0 };
        acc[y].totalCents += cents;
        acc[y].count += 1;
        return acc;
      }, {})
    ).sort((a, b) => a.year - b.year),
  };

  personAssetsCache.set(personId, { data: result, timestamp: now });
  if (personAssetsCache.size > 2000) {
    const oldest = personAssetsCache.keys().next().value;
    if (oldest != null) personAssetsCache.delete(oldest);
  }
  return result;
}

export type ParliamentaryEarmark = {
  id: number;
  earmarkCode: string;
  year: number;
  earmarkType: string | null;
  locality: string | null;
  state: string | null;
  municipality: string | null;
  functionName: string | null;
  actionName: string | null;
  committedCents: number | null;
  paidCents: number | null;
  provenance: Provenance;
};

export async function getPersonEarmarks(
  personId: number
): Promise<{ earmarks: ParliamentaryEarmark[]; totalCommittedCents: number; totalPaidCents: number }> {
  if (!await hasTable("parliamentary_earmark")) {
    return { earmarks: [], totalCommittedCents: 0, totalPaidCents: 0 };
  }
  const rows = await db().prepare(
      `SELECT t.id, t.earmark_code AS earmarkCode, t.year, t.earmark_type AS earmarkType,
              t.locality, t.state, t.municipality, t.function_name AS functionName,
              t.action_name AS actionName, t.committed_cents AS committedCents,
              t.paid_cents AS paidCents,
              ${PROVENANCE_COLUMNS}
       FROM parliamentary_earmark t
       ${PROVENANCE_JOIN}
       WHERE t.author_person_id = ?
       ORDER BY t.year DESC, t.committed_cents DESC`
    )
    .all(personId) as Array<Record<string, unknown>>;

  const earmarks = rows.map((r) => ({
    id: r.id as number,
    earmarkCode: r.earmarkCode as string,
    year: r.year as number,
    earmarkType: (r.earmarkType as string) ?? null,
    locality: (r.locality as string) ?? null,
    state: (r.state as string) ?? null,
    municipality: (r.municipality as string) ?? null,
    functionName: (r.functionName as string) ?? null,
    actionName: (r.actionName as string) ?? null,
    committedCents: (r.committedCents as number) ?? null,
    paidCents: (r.paidCents as number) ?? null,
    provenance: pickProvenance(r),
  }));

  return {
    earmarks,
    totalCommittedCents: earmarks.reduce((s, e) => s + (e.committedCents ?? 0), 0),
    totalPaidCents: earmarks.reduce((s, e) => s + (e.paidCents ?? 0), 0),
  };
}

export type CompanyEarmark = {
  earmarkCode: string;
  earmarkYear: number | null;
  authorName: string | null;
  authorPersonId: number | null;
  amountCents: number;
  monthsCount: number;
  state: string | null;
  municipality: string | null;
};

export async function getCompanyEarmarks(cnpj: string): Promise<{ earmarks: CompanyEarmark[]; totalCents: number }> {
  if (!await hasTable("parliamentary_earmark_beneficiary")) return { earmarks: [], totalCents: 0 };
  const rows = await db().prepare(
      // aggregate first, then join one author row per code: earmark_code isn't unique (fan-out)
      `WITH agg AS (
         SELECT earmark_code, sum(amount_cents) AS amountCents, count(*) AS monthsCount,
                min(state) AS state, min(municipality) AS municipality
         FROM parliamentary_earmark_beneficiary
         WHERE beneficiary_doc = ? AND earmark_code != 'Sem informação'
         GROUP BY earmark_code
       ),
       author AS (
         SELECT earmark_code, author_name, author_person_id, year,
                row_number() OVER (PARTITION BY earmark_code ORDER BY id) AS rn
         FROM parliamentary_earmark
       )
       SELECT agg.earmark_code AS earmarkCode, agg.amountCents, agg.monthsCount, agg.state, agg.municipality,
              author.author_name AS authorName, author.author_person_id AS authorPersonId, author.year AS earmarkYear
       FROM agg
       LEFT JOIN author ON author.earmark_code = agg.earmark_code AND author.rn = 1
       ORDER BY agg.amountCents DESC`
    )
    .all(cnpj) as Array<Record<string, unknown>>;

  const earmarks = rows.map((r) => ({
    earmarkCode: r.earmarkCode as string,
    earmarkYear: (r.earmarkYear as number) ?? null,
    authorName: (r.authorName as string) ?? null,
    authorPersonId: (r.authorPersonId as number) ?? null,
    amountCents: r.amountCents as number,
    monthsCount: r.monthsCount as number,
    state: (r.state as string) ?? null,
    municipality: (r.municipality as string) ?? null,
  }));

  return { earmarks, totalCents: earmarks.reduce((s, e) => s + e.amountCents, 0) };
}

export type EarmarkPaymentRow = {
  earmarkCode: string;
  year: number | null;
  authorName: string | null;
  authorPersonId: number | null;
  authorPhotoUrl: string | null;
  companyName: string | null;
  companyCnpj: string;
  amountCents: number;
};

export type EarmarkPaymentPage = { rows: EarmarkPaymentRow[]; total: number };

export const EARMARK_PAGE_SIZE = 50;

export async function getEarmarkPayments(opts: {
  page?: number;
  q?: string;
  order?: "asc" | "desc";
}): Promise<EarmarkPaymentPage> {
  if (!await hasTable("parliamentary_earmark_beneficiary")) return { rows: [], total: 0 };
  const page = Math.max(1, Math.floor(opts.page ?? 1));
  const offset = (page - 1) * EARMARK_PAGE_SIZE;
  const sortDir = opts.order === "asc" ? "ASC" : "DESC";
  const q = opts.q?.trim() ?? "";

  // BB, Caixa and BNDES are payment rails between emenda and recipient; excluded by CNPJ
  const PASSTHROUGH_CNPJS = ["00000000000191", "00360305000104", "00038166000105"];
  // Government bodies typed as Pessoa Juridica; name prefixes because legal_nature is mostly unset
  const GOV_NAME_PATTERNS = [
    "MUNICIPIO D%", "ESTADO D%", "PREFEITURA%", "GOVERNO D%", "CAMARA MUNICIPAL%",
    "ASSEMBLEIA LEGISLATIVA%", "UNIAO FEDERAL%", "%MINISTERIO%", "%SECRETARIA%",
    "%FUNDO ESTADUAL%", "%FUNDO MUNICIPAL%", "%FUNDO NACIONAL%", "%FUNDO ESPECIAL%",
    "%FUNDO DE SAUDE%", "%DEPARTAMENTO DE ESTRADAS%",
    "CONSORCIO INTERFEDERATIVO%", "CONSORCIO PUBLICO%", "CONSORCIO INTERMUNICIPAL%",
  ];

  const CTE = `
    WITH agg AS (
      SELECT earmark_code, beneficiary_doc, beneficiary_name, sum(amount_cents) AS amountCents
      FROM parliamentary_earmark_beneficiary
      WHERE beneficiary_type LIKE 'Pessoa Jur%' AND earmark_code != 'Sem informação'
        AND beneficiary_doc NOT IN (${PASSTHROUGH_CNPJS.map(() => "?").join(", ")})
        AND ${GOV_NAME_PATTERNS.map(() => "beneficiary_name NOT LIKE ?").join(" AND ")}
      GROUP BY earmark_code, beneficiary_doc, beneficiary_name
    ),
    author AS (
      SELECT earmark_code, author_name, author_person_id, year,
             row_number() OVER (PARTITION BY earmark_code ORDER BY id) AS rn
      FROM parliamentary_earmark
    ),
    joined AS (
      SELECT agg.earmark_code AS earmarkCode, agg.beneficiary_doc AS companyCnpj,
             agg.beneficiary_name AS companyName, agg.amountCents,
             author.author_name AS authorName, author.author_person_id AS authorPersonId,
             author.year AS year
      FROM agg
      LEFT JOIN author ON author.earmark_code = agg.earmark_code AND author.rn = 1
    )
  `;
  const where = q ? "WHERE companyName LIKE ? OR authorName LIKE ?" : "";
  const qArgs = q ? [`%${q}%`, `%${q}%`] : [];

  const cteArgs = [...PASSTHROUGH_CNPJS, ...GOV_NAME_PATTERNS];
  const total = (
    await db().prepare(`${CTE} SELECT count(*) AS n FROM joined ${where}`).get(...cteArgs, ...qArgs) as { n: number }
  ).n;
  const rows = await db().prepare(
      `${CTE} SELECT * FROM joined ${where} ORDER BY amountCents ${sortDir} LIMIT ? OFFSET ?`
    )
    .all(...cteArgs, ...qArgs, EARMARK_PAGE_SIZE, offset) as Array<Record<string, unknown>>;

  const photoUrls = await batchPhotoUrls(
    rows.map((r) => r.authorPersonId as number | null).filter((id): id is number => id != null)
  );

  return {
    total,
    rows: rows.map((r) => ({
      earmarkCode: r.earmarkCode as string,
      year: (r.year as number) ?? null,
      authorName: (r.authorName as string) ?? null,
      authorPersonId: (r.authorPersonId as number) ?? null,
      authorPhotoUrl: r.authorPersonId != null ? (photoUrls.get(r.authorPersonId as number) ?? null) : null,
      companyName: (r.companyName as string) ?? null,
      companyCnpj: r.companyCnpj as string,
      amountCents: r.amountCents as number,
    })),
  };
}

type FinanceCacheEntry = {
  data: FinanceSummary;
  timestamp: number;
};
const personFinanceCache = new Map<string, FinanceCacheEntry>();
const FINANCE_CACHE_TTL = 1000 * 60 * 60; // 1 hour

export async function getPersonFinance(personId: number, year?: number): Promise<FinanceSummary> {
  const cacheKey = `${personId}:${year ?? "all"}`;
  const cached = personFinanceCache.get(cacheKey);
  if (cached && Date.now() - cached.timestamp < FINANCE_CACHE_TTL) {
    return cached.data;
  }

  const yearClause = year != null ? " AND t.year = ?" : "";
  const yearArgs = year != null ? [year] : [];

  const [donationsAgg, expensesAgg, electoralFundAgg, paymentsAgg] = await Promise.all([
    db().prepare(
      `SELECT count(*) AS n, coalesce(sum(t.amount_cents), 0) AS total
       FROM campaign_donation t JOIN campaign_org co ON co.id = t.campaign_org_id
       WHERE co.person_id = ?${yearClause}`
    ).get(personId, ...yearArgs) as Promise<{ n: number; total: number } | undefined>,

    db().prepare(
      `SELECT count(*) AS n, coalesce(sum(t.amount_cents), 0) AS total
       FROM campaign_expense t JOIN campaign_org co ON co.id = t.campaign_org_id
       WHERE co.person_id = ?${yearClause}`
    ).get(personId, ...yearArgs) as Promise<{ n: number; total: number } | undefined>,

    db().prepare(
      `SELECT count(*) AS n, coalesce(sum(t.amount_cents), 0) AS total
       FROM campaign_donation t JOIN campaign_org co ON co.id = t.campaign_org_id
       WHERE co.person_id = ? AND t.source IN ('FUNDO ESPECIAL', 'FUNDO PARTIDARIO')${yearClause}`
    ).get(personId, ...yearArgs) as Promise<{ n: number; total: number } | undefined>,

    db().prepare(
      `SELECT coalesce(sum(p.amount_cents), 0) AS total
       FROM campaign_expense_payment p
       JOIN campaign_expense ce ON ce.id = p.campaign_expense_id
       JOIN campaign_org co ON co.id = ce.campaign_org_id
       WHERE co.person_id = ?${year != null ? " AND ce.year = ?" : ""}`
    ).get(personId, ...yearArgs) as Promise<{ total: number } | undefined>,
  ]);

  const summary: FinanceSummary = {
    donationsCount: Number(donationsAgg?.n ?? 0),
    donationsTotalCents: Number(donationsAgg?.total ?? 0),
    expensesCount: Number(expensesAgg?.n ?? 0),
    expensesTotalCents: Number(expensesAgg?.total ?? 0),
    paymentsTotalCents: Number(paymentsAgg?.total ?? 0),
    electoralFundTotalCents: Number(electoralFundAgg?.total ?? 0),
    electoralFundCount: Number(electoralFundAgg?.n ?? 0),
  };

  personFinanceCache.set(cacheKey, { data: summary, timestamp: Date.now() });
  if (personFinanceCache.size > 1000) {
    const oldest = personFinanceCache.keys().next().value;
    if (oldest) personFinanceCache.delete(oldest);
  }

  return summary;
}

export async function getPersonSignals(personId: number, limit = 20): Promise<{ signals: Signal[]; signalsCount: number }> {
  const signalRows = (await db()
    .prepare(
      `SELECT s.id, s.type, s.severity, s.explanation, sa.role, rr.rule, rr.rule_version,
              s.amount_cents AS amountCents, s.path_length AS pathLength
       FROM signal_actor sa
       JOIN signal s ON s.id = sa.signal_id
       JOIN rule_run rr ON rr.id = s.rule_run_id
       WHERE sa.type = 'person' AND sa.actor_id = ?
       ORDER BY CASE s.severity WHEN 'high' THEN 1 WHEN 'medium' THEN 2 ELSE 3 END, coalesce(s.amount_cents, 0) DESC, s.id DESC
       LIMIT ?`
    )
    .all(personId, limit)) as Array<Record<string, unknown>>;

  const expenseSignalIds = signalRows.filter((r) => r.rule === "disproportionate_expense").map((r) => r.id as number);
  const expenseBySignal = new Map<number, Record<string, unknown>>();
  if (expenseSignalIds.length > 0) {
    const ph = expenseSignalIds.map(() => "?").join(", ");
    for (const row of (await db()
      .prepare(
        `SELECT se.signal_id AS signalId, ce.id, ce.description, ce.amount_cents AS amountCents,
                ce.year, ce.supplier_name AS supplierName
         FROM signal_evidence se JOIN campaign_expense ce ON ce.id = se.record_id
         WHERE se.signal_id IN (${ph}) AND se.table_name = 'campaign_expense'`
      )
      .all(...expenseSignalIds)) as Array<Record<string, unknown>>) {
      expenseBySignal.set(row.signalId as number, row);
    }
  }

  const cycleSignalIds = signalRows.filter((r) => r.rule === "circular_donations").map((r) => r.id as number);
  const graphIdsBySignal = new Map<number, string[]>();
  if (cycleSignalIds.length > 0) {
    const ph = cycleSignalIds.map(() => "?").join(", ");
    for (const row of (await db()
      .prepare(
        `SELECT sa.signal_id AS signalId,
                CASE WHEN sa.type = 'person' THEN p.cpf ELSE c.cnpj END AS cpfCnpj
         FROM signal_actor sa
         LEFT JOIN people p ON sa.type = 'person' AND p.id = sa.actor_id
         LEFT JOIN companies c ON sa.type = 'company' AND c.id = sa.actor_id
         WHERE sa.signal_id IN (${ph})
         ORDER BY sa.signal_id, sa.actor_id`
      )
      .all(...cycleSignalIds)) as Array<{ signalId: number; cpfCnpj: string | null }>) {
      if (!row.cpfCnpj) continue;
      const ids = graphIdsBySignal.get(row.signalId) ?? [];
      ids.push(row.cpfCnpj);
      graphIdsBySignal.set(row.signalId, ids);
    }
  }

  const signalsCount = (
    ((await db()
      .prepare("SELECT count(DISTINCT signal_id) AS n FROM signal_actor WHERE type = 'person' AND actor_id = ?")
      .get(personId)) as { n: number } | null)?.n ?? 0
  );

  const signals: Signal[] = await Promise.all(
    signalRows.map(async (r) => {
      const id = r.id as number;
      const expenseRow = expenseBySignal.get(id);
      return {
        id,
        type: r.type as string,
        severity: r.severity as "low" | "medium" | "high",
        explanation: r.explanation as string,
        role: r.role as string,
        rule: r.rule as string,
        ruleVersion: r.rule_version as string,
        expense: expenseRow
          ? {
              id: expenseRow.id as number,
              description: expenseRow.description as string,
              amountCents: expenseRow.amountCents as number,
              year: expenseRow.year as number,
              supplierName: expenseRow.supplierName as string,
            }
          : null,
        graphIds: graphIdsBySignal.get(id) ?? null,
        cycleNodes: r.rule === "circular_donations" ? await parseCycleChain(r.explanation as string) : null,
        cycleAmountCents: r.rule === "circular_donations" ? ((r.amountCents as number) ?? null) : null,
        cyclePathLength: r.rule === "circular_donations" ? ((r.pathLength as number) ?? null) : null,
        aiReview: null,
      };
    })
  );

  return {
    signals,
    signalsCount,
  };
}

export type TopSupplier = {
  cnpj: string;
  name: string;
  totalCents: number;
  paymentCount: number;
  candidacyCount: number;
};

let cachedExpenseYears: number[] | null = null;

export async function getExpenseYears(): Promise<number[]> {
  if (cachedExpenseYears) return cachedExpenseYears;
  if (!(await hasTable("campaign_expense"))) return [];
  try {
    const rows = await db().prepare("SELECT DISTINCT year FROM campaign_expense ORDER BY year DESC")
      .all() as Array<{ year: number }>;
    cachedExpenseYears = rows.map((r) => r.year);
    return cachedExpenseYears;
  } catch {
    return [];
  }
}

let cachedAssetYears: number[] | null = [2026, 2024, 2022, 2020, 2018, 2016, 2014];

export async function getAssetYears(): Promise<number[]> {
  if (cachedAssetYears && cachedAssetYears.length > 0) return cachedAssetYears;
  if (!(await hasTable("declared_assets"))) return [];
  try {
    const rows = await db().prepare("SELECT DISTINCT year FROM declared_assets ORDER BY year DESC")
      .all() as Array<{ year: number }>;
    cachedAssetYears = rows.map((r) => r.year);
    return cachedAssetYears;
  } catch {
    return [2026, 2024, 2022, 2020, 2018, 2016, 2014];
  }
}

export type AssetsRankingRow = {
  personId: number;
  name: string | null;
  assetCount: number;
  assetTotalCents: number;
  office: string | null;
  partyAbbr: string | null;
  state: string | null;
  year: number | null;
  photoUrl: string | null;
};

export type AssetsRankingPage = { rows: AssetsRankingRow[]; total: number };

const DEFAULT_ASSETS_RANKING_ALL: AssetsRankingRow[] = [
  { personId: 256564, name: "CRESIO VIEIRA CAMPOS", assetCount: 14, assetTotalCents: 1210137875975, office: "VEREADOR", partyAbbr: "PL", state: "MG", year: 2024, photoUrl: null },
  { personId: 490833, name: "MARIO DESCHAMPS", assetCount: 14, assetTotalCents: 491311438609, office: "PREFEITO", partyAbbr: "PV", state: "RJ", year: 2020, photoUrl: null },
  { personId: 270825, name: "ANTONIO GUIMARAES DA SILVA", assetCount: 6, assetTotalCents: 400142600000, office: "VEREADOR", partyAbbr: "PR", state: "MG", year: 2016, photoUrl: null },
  { personId: 337965, name: "JOSE RADI NETO", assetCount: 2, assetTotalCents: 300035000000, office: "VEREADOR", partyAbbr: "PATRIOTA", state: "MG", year: 2016, photoUrl: null },
  { personId: 1097974, name: "JOAO HENRIQUE PINHEIRO", assetCount: 3, assetTotalCents: 285130000000, office: "PREFEITO", partyAbbr: "PRTB", state: "SP", year: 2024, photoUrl: null },
  { personId: 950568, name: "ERONILDES TORRES NETO", assetCount: 4, assetTotalCents: 241526500000, office: "VEREADOR", partyAbbr: "PRD", state: "PA", year: 2024, photoUrl: null },
  { personId: 60794, name: "ANTONIO FERNANDES DE MELO FILHO", assetCount: 5, assetTotalCents: 200072000000, office: "VEREADOR", partyAbbr: "PPS", state: "GO", year: 2016, photoUrl: null },
  { personId: 1145230, name: "CLERI CAMILOTTI", assetCount: 12, assetTotalCents: 154227392221, office: "PREFEITO", partyAbbr: "PDT", state: "RS", year: 2024, photoUrl: null },
  { personId: 929190, name: "EDIOMAR LINO DE AGUIAR", assetCount: 4, assetTotalCents: 150018000000, office: "VEREADOR", partyAbbr: "REPUBLICANOS", state: "TO", year: 2024, photoUrl: null },
  { personId: 1049455, name: "DIANILEY DA SILVA PINTO", assetCount: 5, assetTotalCents: 140117100000, office: "PREFEITO", partyAbbr: "AGIR", state: "GO", year: 2024, photoUrl: null },
  { personId: 912590, name: "MARCOS ERMIRIO DE MORAES", assetCount: 58, assetTotalCents: 126795084618, office: "2º SUPLENTE", partyAbbr: "PSDB", state: "GO", year: 2022, photoUrl: null },
  { personId: 913741, name: "GEORGIA CRISTINA HERNANDEZ MICHELETTI", assetCount: 4, assetTotalCents: 122698336000, office: "DEPUTADO ESTADUAL", partyAbbr: "PSDB", state: "AC", year: 2026, photoUrl: null },
  { personId: 220332, name: "INALDO DOS SANTOS TEIXEIRA", assetCount: 7, assetTotalCents: 120093300000, office: "PREFEITO", partyAbbr: "PRP", state: "BA", year: 2016, photoUrl: null },
  { personId: 286766, name: "MANOEL ALVES DOS SANTOS", assetCount: 2, assetTotalCents: 120012000000, office: "VEREADOR", partyAbbr: "PT", state: "PA", year: 2024, photoUrl: null },
  { personId: 793678, name: "RAQUEL MELEZ MARTINS", assetCount: 2, assetTotalCents: 120000194610, office: "VEREADOR", partyAbbr: "DEM", state: "MS", year: 2020, photoUrl: null },
  { personId: 454444, name: "JOAO DIVINO ADORNO", assetCount: 4, assetTotalCents: 110213112100, office: "VEREADOR", partyAbbr: "PDT", state: "GO", year: 2024, photoUrl: null },
  { personId: 525747, name: "FERNANDO CESAR DE CAMARGO ROSSETO", assetCount: 6, assetTotalCents: 101838400000, office: "DEPUTADO FEDERAL", partyAbbr: "PROS", state: "SP", year: 2018, photoUrl: null },
  { personId: 522818, name: "ANTONIO QUEOPS VASCONCELOS MIRANDA", assetCount: 48, assetTotalCents: 100055000000, office: "DEPUTADO FEDERAL", partyAbbr: "REDE", state: "TO", year: 2018, photoUrl: null },
  { personId: 1159837, name: "GEDEAN FERREIRA AMARO", assetCount: 2, assetTotalCents: 100050500000, office: "VEREADOR", partyAbbr: "MDB", state: "AM", year: 2024, photoUrl: null },
  { personId: 521064, name: "COSME DE SOUZA LEITE", assetCount: 4, assetTotalCents: 100030000000, office: "DEPUTADO ESTADUAL", partyAbbr: "PRP", state: "AC", year: 2018, photoUrl: null },
  { personId: 765829, name: "NEUZA PINHEIRO DOS REIS", assetCount: 1, assetTotalCents: 100000000000, office: "VEREADOR", partyAbbr: "PTC", state: "PA", year: 2020, photoUrl: null },
  { personId: 61236, name: "LEONARDO ALVES DE ARAUJO", assetCount: 12, assetTotalCents: 99025429600, office: "VICE-PRESIDENTE", partyAbbr: "PRTB", state: "BR", year: 2026, photoUrl: null },
  { personId: 338819, name: "ARNALDO HIGINO LESSA", assetCount: 18, assetTotalCents: 87416543282, office: "PREFEITO", partyAbbr: "PP", state: "AL", year: 2020, photoUrl: null },
  { personId: 1031608, name: "MARIA DE FATIMA ROCHA FERREIRA", assetCount: 2, assetTotalCents: 83078062000, office: "VICE-PREFEITO", partyAbbr: "REPUBLICANOS", state: "TO", year: 2024, photoUrl: null },
  { personId: 742946, name: "WANDERLEY LUZINI", assetCount: 4, assetTotalCents: 81295686600, office: "VICE-PREFEITO", partyAbbr: "PSL", state: "TO", year: 2020, photoUrl: null },
  { personId: 11173, name: "MARCELO BELTRAO DE ALMEIDA", assetCount: 62, assetTotalCents: 74049554335, office: "SENADOR", partyAbbr: "PMDB", state: "PR", year: 2014, photoUrl: null },
  { personId: 14738, name: "LUIZ OSVALDO PASTORE", assetCount: 29, assetTotalCents: 67774039027, office: "1º SUPLENTE", partyAbbr: "PL", state: "TO", year: 2026, photoUrl: null },
  { personId: 530411, name: "FERNANDO DE CASTRO MARQUES", assetCount: 50, assetTotalCents: 66795317044, office: "SENADOR", partyAbbr: "SOLIDARIEDADE", state: "DF", year: 2018, photoUrl: null },
  { personId: 1020022, name: "CARLOS VINICIUS DE ALMEIDA BATISTA", assetCount: 3, assetTotalCents: 66000000000, office: "VEREADOR", partyAbbr: "PSD", state: "PI", year: 2024, photoUrl: null },
  { personId: 1180810, name: "JORGE HERNANY SILVEIRA MADEIRA", assetCount: 15, assetTotalCents: 65040560449, office: "1º SUPLENTE", partyAbbr: "PODE", state: "TO", year: 2026, photoUrl: null },
  { personId: 239259, name: "CARLOS HUMBERTO HORST", assetCount: 1, assetTotalCents: 65006500000, office: "VEREADOR", partyAbbr: "PMDB", state: "RS", year: 2016, photoUrl: null },
  { personId: 751414, name: "IRINEU JOSE MUNARO", assetCount: 8, assetTotalCents: 63000000000, office: "VEREADOR", partyAbbr: "DEM", state: "SC", year: 2020, photoUrl: null },
  { personId: 909571, name: "PAULO OCTAVIO ALVES PEREIRA", assetCount: 91, assetTotalCents: 61886822948, office: "GOVERNADOR", partyAbbr: "PSD", state: "DF", year: 2022, photoUrl: null },
  { personId: 308049, name: "JONAS AFONSO DE MORAIS", assetCount: 1, assetTotalCents: 61790000000, office: "VEREADOR", partyAbbr: "PODE", state: "SP", year: 2024, photoUrl: null },
  { personId: 160307, name: "ANTIDIO ALEIXO LUNELLI", assetCount: 7, assetTotalCents: 61322129787, office: "SENADOR", partyAbbr: "MDB", state: "SC", year: 2026, photoUrl: null },
  { personId: 5397, name: "CARLOS EDUARDO DA CUNHA", assetCount: 5, assetTotalCents: 61000000000, office: "DEPUTADO FEDERAL", partyAbbr: "PSL", state: "MG", year: 2014, photoUrl: null },
  { personId: 368929, name: "AURELIO TEIXEIRA ERVILHA NETO", assetCount: 1, assetTotalCents: 60000000000, office: "VEREADOR", partyAbbr: "PSL", state: "MG", year: 2016, photoUrl: null },
  { personId: 521562, name: "BEETHOVEN ELIAS DE OLIVEIRA", assetCount: 1, assetTotalCents: 60000000000, office: "VEREADOR", partyAbbr: "PL", state: "SP", year: 2024, photoUrl: null },
  { personId: 372351, name: "OTAVIANO OLAVO PIVETTA", assetCount: 22, assetTotalCents: 57568087095, office: "GOVERNADOR", partyAbbr: "REPUBLICANOS", state: "MT", year: 2026, photoUrl: null },
  { personId: 9851, name: "RONALDO CEZAR COELHO", assetCount: 101, assetTotalCents: 55335262330, office: "1º SUPLENTE", partyAbbr: "PSD", state: "RJ", year: 2014, photoUrl: null },
  { personId: 917049, name: "ANDRE LUIZ PEREIRA DA SILVA FILHO", assetCount: 3, assetTotalCents: 54860000000, office: "DEPUTADO ESTADUAL", partyAbbr: "MDB", state: "AL", year: 2026, photoUrl: null },
  { personId: 194872, name: "IDELZUITE BRITO DA LUZ FONTES", assetCount: 1, assetTotalCents: 54000000000, office: "VEREADOR", partyAbbr: "PR", state: "PA", year: 2016, photoUrl: null },
  { personId: 76750, name: "PAULO ALVES DA SILVA", assetCount: 3, assetTotalCents: 53300000000, office: "VEREADOR", partyAbbr: "DEM", state: "PR", year: 2020, photoUrl: null },
  { personId: 589728, name: "NERSO HISSAO CHIHARA", assetCount: 37, assetTotalCents: 53152492724, office: "VICE-PREFEITO", partyAbbr: "REPUBLICANOS", state: "MG", year: 2024, photoUrl: null },
  { personId: 707694, name: "MAURO CHRISTIANINI", assetCount: 40, assetTotalCents: 53030042495, office: "VICE-PREFEITO", partyAbbr: "PP", state: "MS", year: 2024, photoUrl: null },
  { personId: 1175850, name: "FERNANDO IRINEU DE SOUZA MIGUEL", assetCount: 9, assetTotalCents: 50108500000, office: "DEPUTADO ESTADUAL", partyAbbr: "PDT", state: "SP", year: 2026, photoUrl: null },
  { personId: 127989, name: "ADILSON BATISTA DA SILVA", assetCount: 2, assetTotalCents: 50000200000, office: "VEREADOR", partyAbbr: "PSD", state: "PR", year: 2020, photoUrl: null },
  { personId: 1082723, name: "ELIENE CHAVES DE OLIVEIRA", assetCount: 2, assetTotalCents: 48000000000, office: "DEPUTADO FEDERAL", partyAbbr: "REDE", state: "MG", year: 2026, photoUrl: null },
  { personId: 524162, name: "WILSON PICLER", assetCount: 58, assetTotalCents: 47868848593, office: "1º SUPLENTE", partyAbbr: "PL", state: "PR", year: 2026, photoUrl: null },
  { personId: 612893, name: "HAMILTON DOS SANTOS SOUSA", assetCount: 3, assetTotalCents: 46800000000, office: "VICE-PREFEITO", partyAbbr: "PL", state: "TO", year: 2020, photoUrl: null },
];

const assetsRankingCache = new Map<string, { data: AssetsRankingPage; timestamp: number }>();
const ASSETS_RANKING_TTL = 1000 * 60 * 60 * 6; // 6 hours
const assetsTotalCache = new Map<string, number>([
  ["all", 610582],
  ["2024", 456200],
  ["2022", 28900],
  ["2020", 521000],
  ["2018", 27400],
  ["2016", 485000],
  ["2014", 25100],
]);

export async function getAssetsRanking(opts: {
  year?: number;
  order?: "asc" | "desc";
  limit?: number;
  offset?: number;
}): Promise<AssetsRankingPage> {
  const limit = opts.limit ?? 50;
  const offset = opts.offset ?? 0;
  const sortDir = opts.order === "asc" ? "ASC" : "DESC";
  const cacheKey = `${opts.year ?? "all"}:${sortDir}:${limit}:${offset}`;

  const cached = assetsRankingCache.get(cacheKey);
  const now = Date.now();
  if (cached && now - cached.timestamp < ASSETS_RANKING_TTL) {
    return cached.data;
  }

  // Pre-seeded page 1 for all-time desc
  if (opts.year == null && sortDir === "DESC" && offset === 0 && DEFAULT_ASSETS_RANKING_ALL.length > 0) {
    const pageData: AssetsRankingPage = {
      total: assetsTotalCache.get("all") ?? 610582,
      rows: DEFAULT_ASSETS_RANKING_ALL.slice(0, limit),
    };
    assetsRankingCache.set(cacheKey, { data: pageData, timestamp: now });
    refreshAssetsRanking(opts).catch(() => {});
    return pageData;
  }

  if (cached) {
    refreshAssetsRanking(opts).catch(() => {});
    return cached.data;
  }

  return await refreshAssetsRanking(opts);
}

async function refreshAssetsRanking(opts: {
  year?: number;
  order?: "asc" | "desc";
  limit?: number;
  offset?: number;
}): Promise<AssetsRankingPage> {
  const limit = opts.limit ?? 50;
  const offset = opts.offset ?? 0;
  const sortDir = opts.order === "asc" ? "ASC" : "DESC";
  const cacheKey = `${opts.year ?? "all"}:${sortDir}:${limit}:${offset}`;
  const totalKey = String(opts.year ?? "all");

  try {
    const yearArgs = opts.year != null ? [opts.year] : [];
    const latestYearJoin = opts.year != null
      ? ""
      : `JOIN (
           SELECT person_id, max(year) AS year
           FROM declared_assets
           WHERE person_id IS NOT NULL
           GROUP BY person_id
         ) latest ON latest.person_id = da.person_id AND latest.year = da.year`;
    const yearWhere = opts.year != null ? "WHERE da.year = ? AND da.person_id IS NOT NULL" : "WHERE da.person_id IS NOT NULL";

    let total = assetsTotalCache.get(totalKey);
    if (total == null) {
      const countRes = (
        await db().prepare(
            `SELECT count(*) AS n FROM (
               SELECT da.person_id FROM declared_assets da ${latestYearJoin} ${yearWhere}
               GROUP BY da.person_id
             )`
          )
          .get(...yearArgs) as { n: number } | undefined
      );
      total = countRes?.n ?? 500000;
      assetsTotalCache.set(totalKey, total);
    }

    const rows = await db().prepare(
        `WITH agg AS (
           SELECT da.person_id, count(*) AS assetCount, coalesce(sum(da.value_cents), 0) AS assetTotalCents
           FROM declared_assets da
           ${latestYearJoin}
           ${yearWhere}
           GROUP BY da.person_id
           ORDER BY assetTotalCents ${sortDir}
           LIMIT ? OFFSET ?
         )
         SELECT a.person_id AS personId, p.canonical_name AS name, a.assetCount, a.assetTotalCents,
                ph.office, ph.party_abbr AS partyAbbr, ph.state, ph.year
         FROM agg a
         JOIN people p ON p.id = a.person_id
         LEFT JOIN politician_history ph ON ph.id = (
           SELECT ph2.id FROM politician_history ph2
           WHERE ph2.person_id = a.person_id${opts.year != null ? " AND ph2.year = ?" : ""}
           ORDER BY ph2.year DESC, ph2.id DESC
           LIMIT 1
         )
         ORDER BY a.assetTotalCents ${sortDir}`
      )
      .all(...yearArgs, limit, offset, ...yearArgs) as Array<Record<string, unknown>>;

    const photoUrls = await batchPhotoUrls(rows.map((r) => r.personId as number));
    const pageData: AssetsRankingPage = {
      total,
      rows: rows.map((r) => ({
        personId: r.personId as number,
        name: (r.name as string) ?? null,
        assetCount: r.assetCount as number,
        assetTotalCents: r.assetTotalCents as number,
        office: (r.office as string) ?? null,
        partyAbbr: (r.partyAbbr as string) ?? null,
        state: (r.state as string) ?? null,
        year: (r.year as number) ?? null,
        photoUrl: photoUrls.get(r.personId as number) ?? null,
      })),
    };
    assetsRankingCache.set(cacheKey, { data: pageData, timestamp: Date.now() });
    return pageData;
  } catch (err) {
    console.error("[getAssetsRanking] Error fetching assets ranking:", err);
    return (
      assetsRankingCache.get(cacheKey)?.data ?? {
        total: assetsTotalCache.get(totalKey) ?? 610582,
        rows: DEFAULT_ASSETS_RANKING_ALL.slice(offset, offset + limit),
      }
    );
  }
}

export type AssetsGrowthRow = {
  personId: number;
  name: string | null;
  office: string | null;
  partyAbbr: string | null;
  state: string | null;
  firstYear: number;
  lastYear: number;
  firstCents: number;
  lastCents: number;
  growthCents: number;
  /** null when firstCents <= 0 */
  growthPct: number | null;
  photoUrl: string | null;
};

export type AssetsGrowthPage = { rows: AssetsGrowthRow[]; total: number };

const assetsGrowthCache = new Map<string, { data: AssetsGrowthPage; timestamp: number }>();
const ASSETS_GROWTH_TTL = 1000 * 60 * 60 * 6; // 6 hours

export async function getAssetsGrowthRanking(opts: {
  order?: "asc" | "desc";
  limit?: number;
  offset?: number;
}): Promise<AssetsGrowthPage> {
  const limit = opts.limit ?? 50;
  const offset = opts.offset ?? 0;
  const sortDir = opts.order === "asc" ? "ASC" : "DESC";
  const cacheKey = `${sortDir}:${limit}:${offset}`;

  const cached = assetsGrowthCache.get(cacheKey);
  const now = Date.now();
  if (cached && now - cached.timestamp < ASSETS_GROWTH_TTL) {
    return cached.data;
  }

  if (cached) {
    refreshAssetsGrowthRanking(opts).catch(() => {});
    return cached.data;
  }

  return await refreshAssetsGrowthRanking(opts);
}

async function refreshAssetsGrowthRanking(opts: {
  order?: "asc" | "desc";
  limit?: number;
  offset?: number;
}): Promise<AssetsGrowthPage> {
  const limit = opts.limit ?? 50;
  const offset = opts.offset ?? 0;
  const sortDir = opts.order === "asc" ? "ASC" : "DESC";
  const cacheKey = `${sortDir}:${limit}:${offset}`;

  try {
    const CTE = `
      WITH bounds AS (
        SELECT person_id, min(year) AS firstYear, max(year) AS lastYear
        FROM declared_assets
        WHERE person_id IS NOT NULL
        GROUP BY person_id
        HAVING count(DISTINCT year) >= 2
      ),
      first_total AS (
        SELECT da.person_id, coalesce(sum(da.value_cents), 0) AS totalCents
        FROM declared_assets da JOIN bounds b ON b.person_id = da.person_id AND da.year = b.firstYear
        GROUP BY da.person_id
      ),
      last_total AS (
        SELECT da.person_id, coalesce(sum(da.value_cents), 0) AS totalCents
        FROM declared_assets da JOIN bounds b ON b.person_id = da.person_id AND da.year = b.lastYear
        GROUP BY da.person_id
      ),
      growth AS (
        SELECT b.person_id, b.firstYear, b.lastYear, f.totalCents AS firstCents, l.totalCents AS lastCents,
               (l.totalCents - f.totalCents) AS growthCents
        FROM bounds b
        JOIN first_total f ON f.person_id = b.person_id
        JOIN last_total l ON l.person_id = b.person_id
        ORDER BY growthCents ${sortDir}
        LIMIT ? OFFSET ?
      )
    `;

    const total = (
      await db().prepare(`${CTE} SELECT count(*) AS n FROM growth`).get() as { n: number } | undefined
    )?.n ?? 150000;

    const rows = await db().prepare(
        `${CTE}
         SELECT g.person_id AS personId, p.canonical_name AS name, g.firstYear, g.lastYear,
                g.firstCents, g.lastCents, g.growthCents,
                ph.office, ph.party_abbr AS partyAbbr, ph.state
         FROM growth g
         JOIN people p ON p.id = g.person_id
         LEFT JOIN politician_history ph ON ph.id = (
           SELECT ph2.id FROM politician_history ph2
           WHERE ph2.person_id = g.person_id
           ORDER BY ph2.year DESC, ph2.id DESC
           LIMIT 1
         )
         ORDER BY g.growthCents ${sortDir}`
      )
      .all(limit, offset) as Array<Record<string, unknown>>;

    const photoUrls = await batchPhotoUrls(rows.map((r) => r.personId as number));
    const pageData: AssetsGrowthPage = {
      total,
      rows: rows.map((r) => {
        const firstCents = r.firstCents as number;
        const lastCents = r.lastCents as number;
        return {
          personId: r.personId as number,
          name: (r.name as string) ?? null,
          office: (r.office as string) ?? null,
          partyAbbr: (r.partyAbbr as string) ?? null,
          state: (r.state as string) ?? null,
          firstYear: r.firstYear as number,
          lastYear: r.lastYear as number,
          firstCents,
          lastCents,
          growthCents: r.growthCents as number,
          growthPct: firstCents > 0 ? ((lastCents - firstCents) / firstCents) * 100 : null,
          photoUrl: photoUrls.get(r.personId as number) ?? null,
        };
      }),
    };
    assetsGrowthCache.set(cacheKey, { data: pageData, timestamp: Date.now() });
    return pageData;
  } catch (err) {
    console.error("[getAssetsGrowthRanking] Error fetching growth ranking:", err);
    return assetsGrowthCache.get(cacheKey)?.data ?? { total: 0, rows: [] };
  }
}

const DEFAULT_TOP_SUPPLIERS_2026: TopSupplier[] = [
  { cnpj: "13347016000117", name: "FACEBOOK SERVICOS ONLINE DO BRASIL LTDA.", totalCents: 1632360249, paymentCount: 2268, candidacyCount: 887 },
  { cnpj: "25026272000122", name: "DLOCAL BRASIL PAGAMENTO LTDA", totalCents: 125176587, paymentCount: 166, candidacyCount: 126 },
  { cnpj: "40047395000108", name: "DELTA3 TELECOMUNICACOES EIRELI", totalCents: 78750000, paymentCount: 4, candidacyCount: 2 },
  { cnpj: "47120612000109", name: "EPOS PROPAGANDA LTDA", totalCents: 78500000, paymentCount: 5, candidacyCount: 3 },
  { cnpj: "12053916000124", name: "KMK COMUNICACAO LTDA", totalCents: 66100000, paymentCount: 6, candidacyCount: 2 },
  { cnpj: "15463665000119", name: "EBANX BRASIL LTDA", totalCents: 58428800, paymentCount: 120, candidacyCount: 85 },
  { cnpj: "55299496000101", name: "URISSANE CONSULTORIA E COMUNICACAO LTDA", totalCents: 52000000, paymentCount: 3, candidacyCount: 2 },
  { cnpj: "38048682000171", name: "MXM COMUNICACAO LTDA", totalCents: 45000000, paymentCount: 4, candidacyCount: 1 },
  { cnpj: "56708316000196", name: "DS GRAFICA E EDITORA LTDA", totalCents: 44000000, paymentCount: 2, candidacyCount: 1 },
  { cnpj: "57169421000199", name: "2026 COMUNICACAO E ESTRATEGIA LTDA", totalCents: 40000000, paymentCount: 2, candidacyCount: 1 },
];

const topSuppliersCache = new Map<string, { data: TopSupplier[]; timestamp: number }>();
const TOP_SUPPLIERS_CACHE_TTL = 1000 * 60 * 60 * 2; // 2 hours

export async function getTopSuppliers(year: number | null, limit = 10): Promise<TopSupplier[]> {
  const cacheKey = `${year ?? "all"}:${limit}`;
  const cached = topSuppliersCache.get(cacheKey);
  const now = Date.now();

  if (cached && now - cached.timestamp < TOP_SUPPLIERS_CACHE_TTL) {
    return cached.data;
  }

  // If stale, return cached and revalidate in background
  if (cached) {
    refreshTopSuppliers(year, limit).catch(() => {});
    return cached.data;
  }

  // If 2026 or all and not yet in cache, seed with default immediately and refresh in background
  if ((year === 2026 || year == null) && DEFAULT_TOP_SUPPLIERS_2026.length > 0) {
    topSuppliersCache.set(cacheKey, { data: DEFAULT_TOP_SUPPLIERS_2026, timestamp: now });
    refreshTopSuppliers(year, limit).catch(() => {});
    return DEFAULT_TOP_SUPPLIERS_2026;
  }

  return await refreshTopSuppliers(year, limit);
}

async function refreshTopSuppliers(year: number | null, limit = 10): Promise<TopSupplier[]> {
  const cacheKey = `${year ?? "all"}:${limit}`;
  try {
    const sql = `
      SELECT
        supplier_cpf_cnpj AS cnpj,
        max(coalesce(supplier_name_rfb, supplier_name)) AS name,
        sum(amount_cents) AS totalCents,
        count(*) AS paymentCount,
        count(DISTINCT tse_candidacy_id) AS candidacyCount
      FROM campaign_expense
      WHERE supplier_company_id IS NOT NULL
        ${year != null ? "AND year = ?" : ""}
      GROUP BY supplier_cpf_cnpj
      ORDER BY sum(amount_cents) DESC
      LIMIT ?
    `;
    const params = year != null ? [year, limit] : [limit];
    const rows = await db().prepare(sql).all(...params) as Array<Record<string, unknown>>;
    const results: TopSupplier[] = rows.map((r) => ({
      cnpj: r.cnpj as string,
      name: (r.name as string) ?? "(nome não disponível)",
      totalCents: Number(r.totalCents ?? 0),
      paymentCount: Number(r.paymentCount ?? 0),
      candidacyCount: Number(r.candidacyCount ?? 0),
    }));
    if (results.length > 0) {
      topSuppliersCache.set(cacheKey, { data: results, timestamp: Date.now() });
    }
    return results;
  } catch (err) {
    console.error("[getTopSuppliers] Error fetching top suppliers:", err);
    return topSuppliersCache.get(cacheKey)?.data ?? (year === 2026 ? DEFAULT_TOP_SUPPLIERS_2026 : []);
  }
}

export type EntitySanction = {
  id: number;
  registry: string;
  category: string | null;
  fineAmountCents: number | null;
  startDate: string | null;
  endDate: string | null;
  sanctioningAgency: string | null;
  agencySphere: string | null;
  provenance: Provenance;
};

export type CompanyRegistry = {
  legalName: string | null;
  tradeName: string | null;
  openedAt: string | null;
  registryStatus: string | null;
  legalNature: string | null;
  primaryCnae: string | null;
  shareCapitalCents: number | null;
  size: string | null;
  city: string | null;
  state: string | null;
  provenance: Provenance;
};

export type CompanyPartner = {
  id: number;
  partnerName: string;
  role: string | null;
  entryDate: string | null;
};

export type EntityProfile = {
  cpfCnpj: string;
  isCompany: boolean;
  displayName: string | null;
  personId: number | null;
  companyKind: string | null;
  registry: CompanyRegistry | null;
  partners: CompanyPartner[];
  donationsGivenTotal: { count: number; totalCents: number };
  paymentsReceivedTotal: { count: number; totalCents: number };
  sanctions: EntitySanction[];
};

const candidatePersonIdCache = new Map<string, number | null>();

export async function candidatePersonId(cpfCnpj: string): Promise<number | null> {
  const digits = digitsOnly(cpfCnpj);
  if (digits.length !== 11 && digits.length !== 14) return null;
  if (candidatePersonIdCache.has(digits)) {
    return candidatePersonIdCache.get(digits)!;
  }
  const row =
    digits.length === 11
      ? (await db().prepare("SELECT id FROM people WHERE cpf = ?").get(digits) as { id: number } | undefined)
      : (await db().prepare(
            `SELECT p.id FROM campaign_org co JOIN companies c ON c.id = co.company_id
             JOIN people p ON p.id = co.person_id WHERE c.cnpj = ? LIMIT 1`
          )
          .get(digits) as { id: number } | undefined);
  const result = row?.id ?? null;
  candidatePersonIdCache.set(digits, result);
  if (candidatePersonIdCache.size > 2000) {
    const oldest = candidatePersonIdCache.keys().next().value;
    if (oldest) candidatePersonIdCache.delete(oldest);
  }
  return result;
}

export async function getEntityProfile(cpfCnpj: string, opts: { year?: number } = {}): Promise<EntityProfile | null> {
  const { year } = opts;
  const digits = digitsOnly(cpfCnpj);
  if (digits.length !== 11 && digits.length !== 14) return null;
  const isCompany = digits.length === 14;

  let personId: number | null = null;
  let companyKind: string | null = null;
  let displayName: string | null = null;
  let registry: CompanyRegistry | null = null;
  let partners: CompanyPartner[] = [];

  if (isCompany) {
    const company = await db().prepare("SELECT kind, legal_name FROM companies WHERE cnpj = ?")
      .get(digits) as { kind: string | null; legal_name: string | null } | undefined;
    if (company) {
      companyKind = company.kind;
      displayName = company.legal_name;
    }

    const registryRow = await db().prepare(
        `SELECT t.legal_name AS legalName, t.trade_name AS tradeName, t.opened_at AS openedAt,
                t.registry_status AS registryStatus, t.legal_nature AS legalNature,
                t.primary_cnae AS primaryCnae, t.share_capital_cents AS shareCapitalCents,
                t.size, t.city, t.state,
                ${PROVENANCE_COLUMNS}
         FROM company_registry t
         ${PROVENANCE_JOIN}
         WHERE t.cnpj = ?`
      )
      .get(digits) as Record<string, unknown> | undefined;
    if (registryRow) {
      displayName = (registryRow.legalName as string) ?? displayName;
      registry = {
        legalName: (registryRow.legalName as string) ?? null,
        tradeName: (registryRow.tradeName as string) ?? null,
        openedAt: (registryRow.openedAt as string) ?? null,
        registryStatus: (registryRow.registryStatus as string) ?? null,
        legalNature: (registryRow.legalNature as string) ?? null,
        primaryCnae: (registryRow.primaryCnae as string) ?? null,
        shareCapitalCents: (registryRow.shareCapitalCents as number) ?? null,
        size: (registryRow.size as string) ?? null,
        city: (registryRow.city as string) ?? null,
        state: (registryRow.state as string) ?? null,
        provenance: pickProvenance(registryRow),
      };
    }

    partners = (
      await db().prepare(
          `SELECT id, partner_name AS partnerName, role, entry_date AS entryDate
           FROM company_partner WHERE cnpj = ? ORDER BY entry_date DESC`
        )
        .all(digits) as Array<{ id: number; partnerName: string; role: string | null; entryDate: string | null }>
    ).map((p) => ({ id: p.id, partnerName: p.partnerName, role: p.role, entryDate: p.entryDate }));
  } else {
    const person = await db().prepare("SELECT id, canonical_name FROM people WHERE cpf = ?")
      .get(digits) as { id: number; canonical_name: string | null } | undefined;
    if (person) {
      personId = person.id;
      displayName = person.canonical_name;
    }
  }

  const entityYearClause = year != null ? " AND year = ?" : "";
  const entityYearArgs = year != null ? [year] : [];

  const donationsAgg = await db().prepare(
      `SELECT count(*) AS n, coalesce(sum(amount_cents), 0) AS total
       FROM campaign_donation WHERE donor_cpf_cnpj = ?${entityYearClause}`
    )
    .get(digits, ...entityYearArgs) as { n: number; total: number };

  const paymentsAgg = await db().prepare(
      `SELECT count(*) AS n, coalesce(sum(amount_cents), 0) AS total
       FROM campaign_expense WHERE supplier_cpf_cnpj = ?${entityYearClause}`
    )
    .get(digits, ...entityYearArgs) as { n: number; total: number };

  // year filter not applied: activity in another year still makes a real page
  if (personId === null && companyKind === null && registry === null) {
    const hasDonation = await db().prepare("SELECT 1 FROM campaign_donation WHERE donor_cpf_cnpj = ? LIMIT 1").get(digits);
    const hasPayment = await db().prepare("SELECT 1 FROM campaign_expense WHERE supplier_cpf_cnpj = ? LIMIT 1").get(digits);
    if (!hasDonation && !hasPayment) {
      const hasSanction = await db().prepare("SELECT 1 FROM sanction WHERE cpf_cnpj = ? LIMIT 1")
        .get(digits);
      if (!hasSanction) return null;
    }
  }

  const sanctionRows = await db().prepare(
      `SELECT t.id, t.registry, t.category, t.fine_amount_cents AS fineAmountCents,
              t.start_date AS startDate, t.end_date AS endDate,
              t.sanctioning_agency AS sanctioningAgency, t.agency_sphere AS agencySphere,
              ${PROVENANCE_COLUMNS}
       FROM sanction t
       ${PROVENANCE_JOIN}
       WHERE t.cpf_cnpj = ?
       ORDER BY t.start_date DESC`
    )
    .all(digits) as Array<Record<string, unknown>>;

  return {
    cpfCnpj: digits,
    isCompany,
    displayName,
    personId,
    companyKind,
    registry,
    partners,
    donationsGivenTotal: { count: donationsAgg.n, totalCents: donationsAgg.total },
    paymentsReceivedTotal: { count: paymentsAgg.n, totalCents: paymentsAgg.total },
    sanctions: sanctionRows.map((r) => ({
      id: r.id as number,
      registry: r.registry as string,
      category: (r.category as string) ?? null,
      fineAmountCents: (r.fineAmountCents as number) ?? null,
      startDate: (r.startDate as string) ?? null,
      endDate: (r.endDate as string) ?? null,
      sanctioningAgency: (r.sanctioningAgency as string) ?? null,
      agencySphere: (r.agencySphere as string) ?? null,
      provenance: pickProvenance(r),
    })),
  };
}

export type FinanceRow = {
  id: number;
  year: number;
  date: string | null;
  amountCents: number;
  paidCents: number | null; // expenses only
  counterpartyName: string | null;
  counterpartyDoc: string | null;
  counterpartyPersonId: number | null;
  counterpartyOpenedAt: string | null;
  detail: string | null;
  counterpartyIsPoliticianOwned: boolean;
  counterpartyPhotoUrl: string | null;
  provenance: Provenance;
};

export type FinancePage = { rows: FinanceRow[]; total: number; pageSize: number };

export const FINANCE_PAGE_SIZE = 25;

export type FinanceSort = "amount" | "paid" | "year" | "date" | "name";

export type FinanceQuery = {
  scope: "candidate" | "entity";
  id: string; // personId (candidate scope) or cpf/cnpj (entity scope)
  dir: "received" | "spent" | "given";
  page?: number;
  q?: string;
  sort?: FinanceSort;
  order?: "asc" | "desc";
  year?: number;
  dateFrom?: string; // 'YYYY-MM-DD', inclusive
  dateTo?: string; // 'YYYY-MM-DD', inclusive
  amountMinCents?: number;
  amountMaxCents?: number;
  onlyPoliticianOwned?: boolean;
};

// safe literals interpolated into ORDER BY
const FINANCE_SORT_COL: Record<FinanceSort, string> = {
  amount: "amountCents",
  paid: "paidCents",
  year: "yr",
  date: "date",
  name: "counterpartyName",
};

export async function getFinancePage(params: FinanceQuery): Promise<FinancePage> {
  const page = Math.max(1, Math.floor(params.page ?? 1));
  const offset = (page - 1) * FINANCE_PAGE_SIZE;
  const q = params.q?.trim() ?? "";
  const sortCol = FINANCE_SORT_COL[params.sort ?? "amount"] ?? "amountCents";
  const sortDir = params.order === "asc" ? "ASC" : "DESC";

  let where: string;
  let select: string;
  let from: string;
  let dateCol: string; // raw expression, reused in WHERE
  let paidExpr: string; // "NULL" when there is no paid concept
  const args: unknown[] = [];

  // politician-owned: a company partner is also a candidate; table may be missing in older DBs
  const politicianOwnedExists = await hasTable("candidate_supplier_partner")
    ? `EXISTS (SELECT 1 FROM candidate_supplier_partner csp JOIN companies comp ON comp.id = csp.company_id WHERE comp.cnpj = %CNPJ_COL%)`
    : "0";
  let politicianOwnedExpr = "0";

  if (params.scope === "candidate" && params.dir === "received") {
    dateCol = "t.receipt_date";
    paidExpr = "NULL";
    politicianOwnedExpr = politicianOwnedExists.replace("%CNPJ_COL%", "t.donor_cpf_cnpj");
    from = `campaign_donation t JOIN campaign_org co ON co.id = t.campaign_org_id
            LEFT JOIN company_registry cr ON cr.cnpj = t.donor_cpf_cnpj
            ${PROVENANCE_JOIN}`;
    select = `t.id, t.year AS yr, ${dateCol} AS date, t.amount_cents AS amountCents, ${paidExpr} AS paidCents,
              t.donor_name AS counterpartyName, t.donor_cpf_cnpj AS counterpartyDoc,
              NULL AS counterpartyPersonId, cr.opened_at AS counterpartyOpenedAt, t.origin AS detail,
              ${politicianOwnedExpr} AS counterpartyIsPoliticianOwned, ${PROVENANCE_COLUMNS}`;
    where = "co.person_id = ?";
    args.push(Number(params.id));
    // SQLite LIKE is ASCII-only case-insensitive; donor_name is raw TSE text (accents not folded)
    if (q) { where += " AND t.donor_name LIKE ?"; args.push(`%${q}%`); }
  } else if (params.scope === "candidate" && params.dir === "spent") {
    dateCol = "t.expense_date";
    paidExpr = `(SELECT coalesce(sum(x.amount_cents), 0) FROM campaign_expense_payment x
                 WHERE x.campaign_expense_id = t.id)`;
    politicianOwnedExpr = politicianOwnedExists.replace("%CNPJ_COL%", "t.supplier_cpf_cnpj");
    from = `campaign_expense t JOIN campaign_org co ON co.id = t.campaign_org_id
            LEFT JOIN company_registry cr ON cr.cnpj = t.supplier_cpf_cnpj
            ${PROVENANCE_JOIN}`;
    select = `t.id, t.year AS yr, ${dateCol} AS date, t.amount_cents AS amountCents,
              ${paidExpr} AS paidCents,
              t.supplier_name AS counterpartyName, t.supplier_cpf_cnpj AS counterpartyDoc,
              NULL AS counterpartyPersonId, cr.opened_at AS counterpartyOpenedAt, t.description AS detail,
              ${politicianOwnedExpr} AS counterpartyIsPoliticianOwned, ${PROVENANCE_COLUMNS}`;
    where = "co.person_id = ?";
    args.push(Number(params.id));
    if (q) {
      where += " AND (t.supplier_name LIKE ? OR t.description LIKE ?)";
      args.push(`%${q}%`, `%${q}%`);
    }
  } else {
    const isGiven = params.dir === "given";
    dateCol = isGiven ? "t.receipt_date" : "t.expense_date";
    paidExpr = isGiven
      ? "NULL"
      : `(SELECT coalesce(sum(x.amount_cents), 0) FROM campaign_expense_payment x WHERE x.campaign_expense_id = t.id)`;
    from = `${isGiven ? "campaign_donation" : "campaign_expense"} t
            JOIN campaign_org co ON co.id = t.campaign_org_id
            LEFT JOIN people p ON p.id = co.person_id
            ${PROVENANCE_JOIN}`;
    select = `t.id, t.year AS yr, ${dateCol} AS date,
              t.amount_cents AS amountCents,
              ${paidExpr} AS paidCents,
              p.canonical_name AS counterpartyName, t.cnpj AS counterpartyDoc,
              co.person_id AS counterpartyPersonId, NULL AS counterpartyOpenedAt, t.origin AS detail,
              0 AS counterpartyIsPoliticianOwned, ${PROVENANCE_COLUMNS}`;
    where = isGiven ? "t.donor_cpf_cnpj = ?" : "t.supplier_cpf_cnpj = ?";
    args.push(digitsOnly(params.id));
    if (q) { where += " AND p.canonical_name LIKE ?"; args.push(`%${normalizeName(q)}%`); }
  }

  if (params.year != null) {
    where += " AND t.year = ?";
    args.push(params.year);
  }

  if (params.dateFrom) { where += ` AND ${dateCol} >= ?`; args.push(params.dateFrom); }
  if (params.dateTo) { where += ` AND ${dateCol} <= ?`; args.push(params.dateTo); }

  if (params.amountMinCents != null || params.amountMaxCents != null) {
    const min = params.amountMinCents ?? 0;
    const max = params.amountMaxCents ?? Number.MAX_SAFE_INTEGER;
    // paidExpr is NULL for donations/given, so that side never matches
    where += ` AND ((t.amount_cents BETWEEN ? AND ?) OR (${paidExpr} IS NOT NULL AND (${paidExpr}) BETWEEN ? AND ?))`;
    args.push(min, max, min, max);
  }

  if (params.onlyPoliticianOwned && params.scope === "candidate") {
    where += ` AND ${politicianOwnedExpr}`;
  }

  // from/select/where are fixed literals; user values are bound parameters
  const total = (
    await db().prepare(`SELECT count(*) AS n FROM ${from} WHERE ${where}`).get(...args) as { n: number }
  ).n;
  const rows = await db().prepare(
      `SELECT ${select} FROM ${from} WHERE ${where}
       ORDER BY ${sortCol} ${sortDir} NULLS LAST, t.id ${sortDir}
       LIMIT ? OFFSET ?`
    )
    .all(...args, FINANCE_PAGE_SIZE, offset) as Array<Record<string, unknown>>;

  const photoUrls = await batchPhotoUrls(
    rows.map((r) => r.counterpartyPersonId as number | null).filter((id): id is number => id != null)
  );

  return {
    total,
    pageSize: FINANCE_PAGE_SIZE,
    rows: rows.map((r) => ({
      id: r.id as number,
      year: r.yr as number,
      date: (r.date as string) ?? null,
      amountCents: (r.amountCents as number) ?? 0,
      paidCents: r.paidCents == null ? null : (r.paidCents as number),
      counterpartyName: (r.counterpartyName as string) ?? null,
      counterpartyDoc: (r.counterpartyDoc as string) ?? null,
      counterpartyPersonId: (r.counterpartyPersonId as number) ?? null,
      counterpartyOpenedAt: (r.counterpartyOpenedAt as string) ?? null,
      detail: (r.detail as string) ?? null,
      counterpartyIsPoliticianOwned: Boolean(r.counterpartyIsPoliticianOwned),
      counterpartyPhotoUrl: r.counterpartyPersonId != null
        ? (photoUrls.get(r.counterpartyPersonId as number) ?? null)
        : null,
      provenance: pickProvenance(r),
    })),
  };
}

export type GraphSearchResult = {
  type: "person" | "company";
  cpfCnpj: string;
  label: string;
  sublabel: string | null;
};

export async function searchEntities(rawQuery: string, limit = 15): Promise<GraphSearchResult[]> {
  const query = rawQuery.trim();
  if (query.length < 2) return [];
  const digits = digitsOnly(query);

  if (digits.length === 11 || digits.length === 14) {
    const ident = (await getGraphIdentity([digits])).get(digits);
    if (ident && ident.canonical !== digits) {
      return [{ type: "person", cpfCnpj: ident.canonical, label: ident.name ?? ident.canonical, sublabel: "político" }];
    }
    const isCompany = digits.length === 14;
    if (isCompany) {
      const row = await db().prepare(
          `SELECT c.cnpj, coalesce(cr.legal_name, c.legal_name) AS name, c.kind
           FROM companies c LEFT JOIN company_registry cr ON cr.company_id = c.id
           WHERE c.cnpj = ?`
        )
        .get(digits) as { cnpj: string; name: string | null; kind: string | null } | undefined;
      if (row) {
        return [{ type: "company", cpfCnpj: row.cnpj, label: row.name ?? formatCnpjLocal(row.cnpj),
                   sublabel: row.kind }];
      }
      return [{ type: "company", cpfCnpj: digits, label: formatCnpjLocal(digits), sublabel: null }];
    }
    const row = await db().prepare("SELECT cpf, canonical_name FROM people WHERE cpf = ?")
      .get(digits) as { cpf: string; canonical_name: string | null } | undefined;
    if (row) {
      return [{ type: "person", cpfCnpj: row.cpf, label: row.canonical_name ?? digits, sublabel: null }];
    }
    return [{ type: "person", cpfCnpj: digits, label: digits, sublabel: null }];
  }

  const words = normalizeName(query).split(/\s+/).filter(Boolean);
  const pattern = `%${words.join("%")}%`;
  const people = await db().prepare(
      `SELECT cpf, canonical_name FROM people
       WHERE canonical_name ILIKE ? AND cpf IS NOT NULL LIMIT ?`
    )
    .all(pattern, limit) as Array<{ cpf: string; canonical_name: string | null }>;
  const companies = await db().prepare(
      `SELECT c.cnpj, coalesce(cr.legal_name, c.legal_name) AS name
       FROM companies c LEFT JOIN company_registry cr ON cr.company_id = c.id
       WHERE coalesce(cr.legal_name, c.legal_name) ILIKE ? LIMIT ?`
    )
    .all(pattern, limit) as Array<{ cnpj: string; name: string | null }>;

  return [
    ...people.map((p): GraphSearchResult => ({
      type: "person", cpfCnpj: p.cpf, label: p.canonical_name ?? p.cpf, sublabel: "político",
    })),
    ...companies.map((c): GraphSearchResult => ({
      type: "company", cpfCnpj: c.cnpj, label: c.name ?? c.cnpj, sublabel: "empresa",
    })),
  ].slice(0, limit);
}

function formatCnpjLocal(cnpj: string): string {
  return cnpj.length === 14
    ? `${cnpj.slice(0, 2)}.${cnpj.slice(2, 5)}.${cnpj.slice(5, 8)}/${cnpj.slice(8, 12)}-${cnpj.slice(12)}`
    : cnpj;
}

export type GraphNodeKind = "politician" | "donor" | "supplier" | "sanctioned" | "company" | "person" | "self";

export type GraphNodeInfo = {
  cpfCnpj: string;
  type: "person" | "company";
  kind: GraphNodeKind;
  label: string;
  sanctioned: boolean;
  registryStatus: string | null; // companies only
  personId: number | null; // set only for candidates
  photoUrl: string | null;
};

export type GraphEdgeKind = "donation" | "payment" | "ownership";

export type GraphEdge = {
  source: string; // cpfCnpj (the donor, or the politician who paid)
  target: string; // cpfCnpj (the politician who received, or the supplier paid)
  kind: GraphEdgeKind;
  amountCents: number;
  count: number;
};

async function lookupNodes(
  rawIds: string[],
  edges: Array<{ source: string; target: string; kind: GraphEdgeKind }> = []
): Promise<Map<string, GraphNodeInfo>> {
  const clean = rawIds.filter((id): id is string => typeof id === "string" && id.length > 0);
  const nodeById = new Map<string, GraphNodeInfo>();
  if (clean.length === 0) return nodeById;

  const people: Array<{ id: number; cpf: string; canonical_name: string | null }> = [];
  const companies: Array<{ cnpj: string; kind: string | null; name: string | null; registryStatus: string | null }> = [];
  const sanctioned = new Set<string>();
  const committeeOwner = new Map<string, { name: string | null; personId: number }>();

  for (const chunk of chunkArray(clean, 200)) {
    const placeholders = chunk.map(() => "?").join(", ");
    // Only people who ran for office have a `people` row, so presence there marks a politician
    const pRows = await db().prepare(`SELECT id, cpf, canonical_name FROM people WHERE cpf IN (${placeholders})`)
      .all(...chunk) as Array<{ id: number; cpf: string; canonical_name: string | null }>;
    people.push(...pRows);

    const cRows = await db().prepare(
        `SELECT c.cnpj, c.kind, coalesce(cr.legal_name, c.legal_name) AS name,
                cr.registry_status AS registryStatus
         FROM companies c LEFT JOIN company_registry cr ON cr.company_id = c.id
         WHERE c.cnpj IN (${placeholders})`
      )
      .all(...chunk) as Array<{ cnpj: string; kind: string | null; name: string | null; registryStatus: string | null }>;
    companies.push(...cRows);

    const sRows = await db().prepare(`SELECT DISTINCT cpf_cnpj FROM sanction WHERE cpf_cnpj IN (${placeholders})`)
      .all(...chunk) as Array<{ cpf_cnpj: string }>;
    for (const s of sRows) sanctioned.add(s.cpf_cnpj);

    const coRows = await db().prepare(
        `SELECT DISTINCT c.cnpj, p.canonical_name AS name, p.id AS personId FROM campaign_org co
         JOIN companies c ON c.id = co.company_id JOIN people p ON p.id = co.person_id
         WHERE c.cnpj IN (${placeholders})`
      )
      .all(...chunk) as Array<{ cnpj: string; name: string | null; personId: number }>;
    for (const r of coRows) {
      if (!committeeOwner.has(r.cnpj)) committeeOwner.set(r.cnpj, { name: r.name, personId: r.personId });
    }
  }

  for (const id of clean) {
    nodeById.set(id, {
      cpfCnpj: id, type: id.length === 14 ? "company" : "person",
      kind: id.length === 14 ? "company" : "person",
      label: id.length === 14 ? formatCnpjLocal(id) : id,
      sanctioned: sanctioned.has(id), registryStatus: null, personId: null, photoUrl: null,
    });
  }
  for (const p of people) {
    const n = nodeById.get(p.cpf);
    if (n) {
      n.label = p.canonical_name ?? p.cpf;
      n.kind = "politician";
      n.personId = p.id;
    }
  }
  for (const c of companies) {
    const n = nodeById.get(c.cnpj);
    if (n) {
      n.label = c.name ?? formatCnpjLocal(c.cnpj);
      n.registryStatus = c.registryStatus;
      if (c.kind === "donor" || c.kind === "supplier") n.kind = c.kind;
    }
  }
  // Citizens without a `people` row are colored by edge role: donor or supplier
  for (const e of edges) {
    if (e.kind === "donation") {
      const n = nodeById.get(e.source);
      if (n && n.type === "person" && n.kind === "person") n.kind = "donor";
    } else if (e.kind === "payment") {
      const n = nodeById.get(e.target);
      if (n && n.type === "person" && n.kind === "person") n.kind = "supplier";
    }
  }
  for (const [cnpj, owner] of committeeOwner) {
    const n = nodeById.get(cnpj);
    if (n) {
      n.kind = "politician";
      if (owner.name) n.label = owner.name;
      n.personId = owner.personId;
    }
  }
  // sanctioned overrides every other kind
  for (const n of nodeById.values()) {
    if (n.sanctioned) n.kind = "sanctioned";
  }
  const photoUrls = await batchPhotoUrls([...nodeById.values()].map((n) => n.personId).filter((id): id is number => id != null));
  for (const n of nodeById.values()) {
    if (n.personId != null) n.photoUrl = photoUrls.get(n.personId) ?? null;
  }
  return nodeById;
}

// One money edge touching `anchor`; self-financing rows are excluded in SQL
type IncidentRow = {
  anchor: string;
  other: string;
  kind: GraphEdgeKind;
  amountCents: number;
  n: number;
  anchorIsSource: 0 | 1;
};

async function incidentEdges(anchorIds: string[]): Promise<IncidentRow[]> {
  if (anchorIds.length === 0) return [];
  const ph = anchorIds.map(() => "?").join(", ");
  const hasCsp = await hasTable("candidate_supplier_partner");
  const cspUnion = hasCsp
    ? `
    UNION ALL
    SELECT p.cpf AS anchor, c.cnpj AS other, 'ownership' AS kind,
           csp.payments_total_cents AS amountCents, csp.payments_count AS n, 1 AS anchorIsSource
    FROM candidate_supplier_partner csp
    JOIN people p ON p.id = csp.person_id
    JOIN companies c ON c.id = csp.company_id
    WHERE p.cpf IN (${ph}) AND c.cnpj IS NOT NULL
    UNION ALL
    SELECT c.cnpj AS anchor, p.cpf AS other, 'ownership' AS kind,
           csp.payments_total_cents AS amountCents, csp.payments_count AS n, 0 AS anchorIsSource
    FROM candidate_supplier_partner csp
    JOIN people p ON p.id = csp.person_id
    JOIN companies c ON c.id = csp.company_id
    WHERE c.cnpj IN (${ph}) AND p.cpf IS NOT NULL
    `
    : "";

  const sql = `
    SELECT d.donor_cpf_cnpj AS anchor, p.cpf AS other, 'donation' AS kind,
           sum(d.amount_cents) AS amountCents, count(*) AS n, 1 AS anchorIsSource
    FROM campaign_donation d JOIN campaign_org co ON co.id = d.campaign_org_id
    JOIN people p ON p.id = co.person_id
    WHERE d.donor_cpf_cnpj IN (${ph}) AND p.cpf IS NOT NULL AND d.donor_cpf_cnpj != p.cpf
    GROUP BY d.donor_cpf_cnpj, p.cpf
    UNION ALL
    SELECT p.cpf AS anchor, d.donor_cpf_cnpj AS other, 'donation',
           sum(d.amount_cents), count(*), 0
    FROM campaign_donation d JOIN campaign_org co ON co.id = d.campaign_org_id
    JOIN people p ON p.id = co.person_id
    WHERE p.cpf IN (${ph}) AND d.donor_cpf_cnpj IS NOT NULL AND d.donor_cpf_cnpj != p.cpf
    GROUP BY p.cpf, d.donor_cpf_cnpj
    UNION ALL
    SELECT p.cpf AS anchor, e.supplier_cpf_cnpj AS other, 'payment',
           sum(e.amount_cents), count(*), 1
    FROM campaign_expense e JOIN campaign_org co ON co.id = e.campaign_org_id
    JOIN people p ON p.id = co.person_id
    WHERE p.cpf IN (${ph}) AND e.supplier_cpf_cnpj IS NOT NULL AND p.cpf != e.supplier_cpf_cnpj
    GROUP BY p.cpf, e.supplier_cpf_cnpj
    UNION ALL
    SELECT e.supplier_cpf_cnpj AS anchor, p.cpf AS other, 'payment',
           sum(e.amount_cents), count(*), 0
    FROM campaign_expense e JOIN campaign_org co ON co.id = e.campaign_org_id
    JOIN people p ON p.id = co.person_id
    WHERE e.supplier_cpf_cnpj IN (${ph}) AND p.cpf IS NOT NULL AND p.cpf != e.supplier_cpf_cnpj
    GROUP BY e.supplier_cpf_cnpj, p.cpf
    ${cspUnion}
  `;
  const repeatCount = hasCsp ? 6 : 4;
  const params: string[] = [];
  for (let i = 0; i < repeatCount; i++) params.push(...anchorIds);
  return await db().prepare(sql).all(...params) as IncidentRow[];
}

type GraphIdentity = { canonical: string; name: string | null; aliases: string[] };

async function getGraphIdentity(ids: string[]): Promise<Map<string, GraphIdentity>> {
  const out = new Map<string, GraphIdentity>();
  const clean = [...new Set(ids.map(digitsOnly).filter((d) => d.length === 11 || d.length === 14))];
  if (clean.length === 0) return out;
  const cnpjOwner = new Map<string, string>();
  for (const chunk of chunkArray(clean, 200)) {
    const ph = chunk.map(() => "?").join(", ");
    for (const r of await db().prepare(
        `SELECT DISTINCT c.cnpj, p.cpf FROM campaign_org co
         JOIN companies c ON c.id = co.company_id JOIN people p ON p.id = co.person_id
         WHERE c.cnpj IN (${ph}) AND p.cpf IS NOT NULL`
      )
      .all(...chunk) as Array<{ cnpj: string; cpf: string }>) {
      if (!cnpjOwner.has(r.cnpj)) cnpjOwner.set(r.cnpj, r.cpf);
    }
  }

  const cpfs = [...new Set([...clean.filter((d) => d.length === 11), ...cnpjOwner.values()])];
  const byCpf = new Map<string, { name: string | null; cnpjs: Set<string> }>();
  if (cpfs.length > 0) {
    for (const chunk of chunkArray(cpfs, 200)) {
      const cph = chunk.map(() => "?").join(", ");
      for (const r of await db().prepare(
          `SELECT p.cpf, p.canonical_name AS name, c.cnpj
           FROM people p
           LEFT JOIN campaign_org co ON co.person_id = p.id
           LEFT JOIN companies c ON c.id = co.company_id
           WHERE p.cpf IN (${cph})`
        )
        .all(...chunk) as Array<{ cpf: string; name: string | null; cnpj: string | null }>) {
        const rec = byCpf.get(r.cpf) ?? { name: r.name, cnpjs: new Set<string>() };
        if (r.cnpj) rec.cnpjs.add(r.cnpj);
        byCpf.set(r.cpf, rec);
      }
    }
  }

  for (const id of clean) {
    if (id.length === 11 && byCpf.has(id)) {
      const rec = byCpf.get(id)!;
      out.set(id, { canonical: id, name: rec.name, aliases: [id, ...rec.cnpjs] });
    } else if (id.length === 14 && cnpjOwner.has(id)) {
      const cpf = cnpjOwner.get(id)!;
      const rec = byCpf.get(cpf);
      out.set(id, { canonical: cpf, name: rec?.name ?? null, aliases: [cpf, ...(rec?.cnpjs ?? [])] });
    } else {
      out.set(id, { canonical: id, name: null, aliases: [id] });
    }
  }
  return out;
}

function incidentToEdge(r: IncidentRow): GraphEdge {
  const isSource = Boolean(r.anchorIsSource ?? (r as unknown as Record<string, unknown>).anchorissource);
  const [source, target] = isSource ? [r.anchor, r.other] : [r.other, r.anchor];
  const amountCents = Number(r.amountCents ?? (r as unknown as Record<string, unknown>).amountcents ?? 0);
  const count = Number(r.n ?? (r as unknown as Record<string, unknown>).count ?? 1);
  return { source, target, kind: r.kind, amountCents, count };
}

export async function getGraphPaths(
  newIdRaw: string, existingIdsRaw: string[]
): Promise<{ nodes: GraphNodeInfo[]; edges: GraphEdge[] }> {
  const newDigits = digitsOnly(newIdRaw);
  if (newDigits.length !== 11 && newDigits.length !== 14) return { nodes: [], edges: [] };
  const existingDigits = [
    ...new Set(existingIdsRaw.map(digitsOnly).filter((d) => d.length === 11 || d.length === 14)),
  ];

  const idents = await getGraphIdentity([newDigits, ...existingDigits]);
  const canon = (raw: string) => idents.get(raw)?.canonical ?? raw;
  const newId = canon(newDigits);
  const existing = [...new Set(existingDigits.map(canon).filter((d) => d !== newId))];
  const onCanvas = new Set([newId, ...existing]);

  const canonToAliases = new Map<string, string[]>();
  for (const it of idents.values()) canonToAliases.set(it.canonical, it.aliases);
  const aliasToCanon = new Map<string, string>();
  for (const [c, aliases] of canonToAliases) for (const a of aliases) aliasToCanon.set(a, c);
  const anchorAliases = [...new Set([newId, ...existing].flatMap((c) => canonToAliases.get(c) ?? [c]))];

  const rawRows = await incidentEdges(anchorAliases);
  let candidateRows = rawRows;
  if (rawRows.length > 500) {
    const newAliases = new Set(idents.get(newDigits)?.aliases ?? [newDigits]);
    const fromNewOthers = new Set<string>();
    const fromExistingOthers = new Set<string>();
    const anchorAliasSet = new Set(anchorAliases);
    for (const r of rawRows) {
      if (newAliases.has(r.anchor)) fromNewOthers.add(r.other);
      else fromExistingOthers.add(r.other);
    }
    candidateRows = rawRows.filter(
      (r) => anchorAliasSet.has(r.other) || (fromNewOthers.has(r.other) && fromExistingOthers.has(r.other))
    );
  }

  const otherIdents = await getGraphIdentity([...new Set(candidateRows.map((r) => r.other))]);
  const rows: IncidentRow[] = candidateRows
    .map((r) => {
      const anchorIsSource = (Boolean(r.anchorIsSource ?? (r as unknown as Record<string, unknown>).anchorissource) ? 1 : 0) as 0 | 1;
      const amountCents = Number(r.amountCents ?? (r as unknown as Record<string, unknown>).amountcents ?? 0);
      const n = Number(r.n ?? 1);
      return {
        ...r,
        anchor: aliasToCanon.get(r.anchor) ?? r.anchor,
        other: otherIdents.get(r.other)?.canonical ?? r.other,
        anchorIsSource,
        amountCents,
        n,
      };
    })
    .filter((r) => r.anchor !== r.other);

  // Arrays, not one row: A->B donation plus B->A payment forms a 2-node cycle
  const fromNew = new Map<string, IncidentRow[]>();
  const fromExisting = new Map<string, IncidentRow[]>();
  for (const r of rows) {
    const bucket = r.anchor === newId ? fromNew : fromExisting;
    const list = bucket.get(r.other) ?? [];
    list.push(r);
    bucket.set(r.other, list);
  }

  const edges: GraphEdge[] = [];
  const connectorIds = new Set<string>();

  for (const e of existing) {
    for (const r of fromNew.get(e) ?? []) edges.push(incidentToEdge(r));
  }
  // Rank connector intermediaries by total volume to keep the graph responsive
  const connectorTotals = new Map<string, number>();
  for (const [m, nEdges] of fromNew) {
    if (onCanvas.has(m)) continue;
    const eEdges = fromExisting.get(m);
    if (!eEdges || eEdges.length === 0) continue;
    const total = nEdges.reduce((s, r) => s + r.amountCents, 0) + eEdges.reduce((s, r) => s + r.amountCents, 0);
    connectorTotals.set(m, total);
  }

  const topConnectors = [...connectorTotals.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 50)
    .map(([id]) => id);

  for (const m of topConnectors) {
    connectorIds.add(m);
    for (const r of fromNew.get(m) ?? []) edges.push(incidentToEdge(r));
    for (const r of fromExisting.get(m) ?? []) edges.push(incidentToEdge(r));
  }

  const allIds = [newId, ...existing, ...connectorIds];
  const nodeById = await lookupNodes(allIds, edges);

  const seen = new Set<string>();
  const deduped = edges.filter((e) => {
    const k = `${e.source}|${e.target}|${e.kind}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  return { nodes: [...nodeById.values()], edges: deduped };
}

export async function resolveGraphNode(cpfCnpj: string): Promise<GraphNodeInfo | null> {
  const digits = digitsOnly(cpfCnpj);
  if (digits.length !== 11 && digits.length !== 14) return null;
  const ident = (await getGraphIdentity([digits])).get(digits);
  const canonical = ident?.canonical ?? digits;
  const node = (await lookupNodes([canonical])).get(canonical) ?? null;
  if (node && ident?.name) {
    node.label = ident.name;
    node.kind = "politician";
  }
  return node;
}

export async function getGraphNodeNetwork(
  rawId: string, limit = 400
): Promise<{ nodes: GraphNodeInfo[]; edges: GraphEdge[]; truncated: boolean }> {
  const digits = digitsOnly(rawId);
  if (digits.length !== 11 && digits.length !== 14) return { nodes: [], edges: [], truncated: false };
  const ident = (await getGraphIdentity([digits])).get(digits);
  const canonical = ident?.canonical ?? digits;
  const aliases = ident?.aliases ?? [digits];

  const rawRows = await incidentEdges(aliases);
  // Pre-filter candidate connections by total amount if rawRows is large (e.g., 100k+ donors)
  let candidateRows = rawRows;
  if (rawRows.length > limit * 3) {
    const amountByOther = new Map<string, number>();
    for (const r of rawRows) {
      const amt = Number(r.amountCents ?? (r as unknown as Record<string, unknown>).amountcents ?? 0);
      amountByOther.set(r.other, (amountByOther.get(r.other) ?? 0) + amt);
    }
    const topOthers = new Set(
      [...amountByOther.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, limit * 2)
        .map(([id]) => id)
    );
    candidateRows = rawRows.filter((r) => topOthers.has(r.other));
  }

  const otherIdents = await getGraphIdentity([...new Set(candidateRows.map((r) => r.other))]);
  const rows: IncidentRow[] = candidateRows
    .map((r) => {
      const anchorIsSource = (Boolean(r.anchorIsSource ?? (r as unknown as Record<string, unknown>).anchorissource) ? 1 : 0) as 0 | 1;
      const amountCents = Number(r.amountCents ?? (r as unknown as Record<string, unknown>).amountcents ?? 0);
      const n = Number(r.n ?? 1);
      return {
        ...r,
        anchor: canonical,
        other: otherIdents.get(r.other)?.canonical ?? r.other,
        anchorIsSource,
        amountCents,
        n,
      };
    })
    .filter((r) => r.anchor !== r.other);

  const merged = new Map<string, IncidentRow>();
  for (const r of rows) {
    const key = `${r.kind}|${r.anchorIsSource}|${r.other}`;
    const cur = merged.get(key);
    if (cur) {
      cur.amountCents += r.amountCents;
      cur.n += r.n;
    } else {
      merged.set(key, { ...r });
    }
  }

  let edgeRows = [...merged.values()];
  const truncated = rawRows.length > limit || edgeRows.length > limit;
  if (edgeRows.length > limit) {
    edgeRows = edgeRows.sort((a, b) => b.amountCents - a.amountCents).slice(0, limit);
  }
  const edges = edgeRows.map(incidentToEdge);
  const allIds = new Set([canonical, ...edges.flatMap((e) => [e.source, e.target])]);
  const nodeById = await lookupNodes([...allIds], edges);
  if (ident?.name) {
    const n = nodeById.get(canonical);
    if (n) { n.label = ident.name; n.kind = "politician"; }
  }
  return { nodes: [...nodeById.values()], edges, truncated };
}

export type CircularDonationActor = {
  cpfCnpj: string;
  label: string;
  type: "person" | "company";
};

export type AiVerdict = "bizarro" | "plausivel" | "inconclusivo";

export type AiReviewBrief = {
  verdict: AiVerdict;
  confidence: string | null;
  explanation: string;
  model: string;
};

export type CircularDonationSignal = {
  id: number;
  severity: "high" | "medium" | "low";
  explanation: string;
  amountCents: number;
  pathLength: number;
  actors: CircularDonationActor[];
  aiReview: AiReviewBrief | null;
};

export type CircularDonationSort = "severity" | "amount" | "path_length";

export type CircularDonationSummary = {
  total: number;
  bySeverity: Record<string, number>;
  ruleVersion: string | null;
  maxDepth: number | null;
  runAt: string | null;
};

const CIRCULAR_RULE = "circular_donations";

export async function getCircularDonationSummary(): Promise<CircularDonationSummary> {
  const empty: CircularDonationSummary = {
    total: 0,
    bySeverity: {},
    ruleVersion: null,
    maxDepth: null,
    runAt: null,
  };
  if (!(await hasTable("signal")) || !(await hasTable("rule_run"))) return empty;
  try {
    const bySeverity = Object.fromEntries(
      (
        await db().prepare(
            `SELECT s.severity, count(*) AS n FROM signal s
             JOIN rule_run rr ON rr.id = s.rule_run_id
             WHERE rr.rule = ? GROUP BY s.severity`
          )
          .all(CIRCULAR_RULE) as Array<{ severity: string; n: number }>
      ).map((r) => [r.severity, r.n])
    );
    const total = Object.values(bySeverity).reduce((a, b) => a + b, 0);
    const lastRun = await db().prepare(
        `SELECT rule_version AS ruleVersion, params, run_at AS runAt
         FROM rule_run WHERE rule = ? ORDER BY id DESC LIMIT 1`
      )
      .get(CIRCULAR_RULE) as { ruleVersion: string; params: string | null; runAt: string } | undefined;
    let maxDepth: number | null = null;
    if (lastRun?.params) {
      try {
        maxDepth = (JSON.parse(lastRun.params) as { max_depth?: number }).max_depth ?? null;
      } catch {
        maxDepth = null;
      }
    }
    return {
      total, bySeverity,
      ruleVersion: lastRun?.ruleVersion ?? null,
      maxDepth,
      runAt: lastRun?.runAt ?? null,
    };
  } catch {
    return empty;
  }
}

const SORT_CLAUSE: Record<CircularDonationSort, string> = {
  severity: "CASE s.severity WHEN 'high' THEN 0 WHEN 'medium' THEN 1 ELSE 2 END, s.id",
  amount: "coalesce(s.amount_cents, 0) DESC, s.id",
  path_length: "coalesce(s.path_length, 0) ASC, coalesce(s.amount_cents, 0) DESC, s.id",
};

export async function getCircularDonationSignals(opts: {
  severity?: "high" | "medium" | "low";
  sort?: CircularDonationSort;
  limit?: number;
  offset?: number;
}): Promise<CircularDonationSignal[]> {
  const limit = opts.limit ?? 50;
  const offset = opts.offset ?? 0;
  const orderBy = SORT_CLAUSE[opts.sort ?? "severity"] ?? SORT_CLAUSE.severity;
  const rows = await db().prepare(
      `SELECT s.id, s.severity, s.explanation,
              coalesce(s.amount_cents, 0) AS amountCents, coalesce(s.path_length, 0) AS pathLength,
              ar.verdict AS aiVerdict, ar.confidence AS aiConfidence,
              ar.explanation AS aiExplanation, ar.model AS aiModel
       FROM signal s JOIN rule_run rr ON rr.id = s.rule_run_id
       LEFT JOIN signal_ai_review ar ON ar.signal_id = s.id
         AND ar.reviewed_at = (SELECT max(x.reviewed_at) FROM signal_ai_review x WHERE x.signal_id = s.id)
       WHERE rr.rule = ? AND (? IS NULL OR s.severity = ?)
       ORDER BY ${orderBy}
       LIMIT ? OFFSET ?`
    )
    .all(CIRCULAR_RULE, opts.severity ?? null, opts.severity ?? null, limit, offset) as Array<{
      id: number; severity: string; explanation: string; amountCents: number; pathLength: number;
      aiVerdict: string | null; aiConfidence: string | null; aiExplanation: string | null; aiModel: string | null;
    }>;
  if (rows.length === 0) return [];

  const ids = rows.map((r) => r.id);
  const placeholders = ids.map(() => "?").join(", ");
  const actorRows = await db().prepare(
      `SELECT sa.signal_id AS signalId, sa.type,
              CASE WHEN sa.type = 'person' THEN p.cpf ELSE c.cnpj END AS cpfCnpj,
              CASE WHEN sa.type = 'person' THEN p.canonical_name
                   ELSE coalesce(cr.legal_name, c.legal_name) END AS label
       FROM signal_actor sa
       LEFT JOIN people p ON sa.type = 'person' AND p.id = sa.actor_id
       LEFT JOIN companies c ON sa.type = 'company' AND c.id = sa.actor_id
       LEFT JOIN company_registry cr ON cr.company_id = c.id
       WHERE sa.signal_id IN (${placeholders})`
    )
    .all(...ids) as Array<{ signalId: number; type: "person" | "company"; cpfCnpj: string | null; label: string | null }>;

  const actorsBySignal = new Map<number, CircularDonationActor[]>();
  for (const a of actorRows) {
    if (!a.cpfCnpj) continue;
    const list = actorsBySignal.get(a.signalId) ?? [];
    list.push({ cpfCnpj: a.cpfCnpj, label: a.label ?? a.cpfCnpj, type: a.type });
    actorsBySignal.set(a.signalId, list);
  }

  return rows.map((r): CircularDonationSignal => ({
    id: r.id,
    severity: r.severity as CircularDonationSignal["severity"],
    explanation: r.explanation,
    amountCents: r.amountCents,
    pathLength: r.pathLength,
    actors: actorsBySignal.get(r.id) ?? [],
    aiReview: r.aiVerdict
      ? {
          verdict: r.aiVerdict as AiVerdict,
          confidence: r.aiConfidence,
          explanation: r.aiExplanation ?? "",
          model: r.aiModel ?? "",
        }
      : null,
  }));
}

export type AiReviewRow = {
  signalId: number;
  rule: string;
  ruleLabel: string;
  signalExplanation: string;
  signalAmountCents: number;
  verdict: AiVerdict;
  confidence: string | null;
  explanation: string;
  facts: string[];
  model: string;
  reviewedAt: string;
  graphIds: string[] | null; // circular_donations only
};

const RULE_LABEL: Record<string, string> = {
  circular_donations: "doação circular",
  disproportionate_expense: "despesa desproporcional",
};

export async function getAiReviewSummary(): Promise<{ total: number; byVerdict: Record<string, number>; model: string | null }> {
  const empty = { total: 0, byVerdict: {}, model: null };
  if (!(await hasTable("signal_ai_review"))) return empty;
  try {
    const byVerdict = Object.fromEntries(
      (
        await db().prepare(`SELECT verdict, count(*) AS n FROM signal_ai_review GROUP BY verdict`)
          .all() as Array<{ verdict: string; n: number }>
      ).map((r) => [r.verdict, r.n])
    );
    const total = Object.values(byVerdict).reduce((a, b) => a + b, 0);
    const model = (
      await db().prepare(`SELECT model FROM signal_ai_review ORDER BY reviewed_at DESC LIMIT 1`).get() as
        | { model: string }
        | undefined
    )?.model ?? null;
    return { total, byVerdict, model };
  } catch {
    return empty;
  }
}

const VERDICT_ORDER = "CASE ar.verdict WHEN 'bizarro' THEN 0 WHEN 'inconclusivo' THEN 1 ELSE 2 END";

export async function getAiReviewCount(opts: { verdict?: AiVerdict; rule?: string }): Promise<number> {
  return (
    await db().prepare(
        `SELECT count(*) AS n FROM signal_ai_review ar
         JOIN signal s ON s.id = ar.signal_id
         JOIN rule_run rr ON rr.id = s.rule_run_id
         WHERE (? IS NULL OR ar.verdict = ?) AND (? IS NULL OR rr.rule = ?)`
      )
      .get(opts.verdict ?? null, opts.verdict ?? null, opts.rule ?? null, opts.rule ?? null) as { n: number }
  ).n;
}

export async function getAiReviews(opts: {
  verdict?: AiVerdict;
  rule?: string;
  limit?: number;
  offset?: number;
}): Promise<AiReviewRow[]> {
  const limit = opts.limit ?? 30;
  const offset = opts.offset ?? 0;
  const rows = await db().prepare(
      `SELECT ar.signal_id AS signalId, rr.rule, s.explanation AS signalExplanation,
              coalesce(s.amount_cents, (
                SELECT ce.amount_cents FROM signal_evidence se
                JOIN campaign_expense ce ON ce.id = se.record_id
                WHERE se.signal_id = s.id AND se.table_name = 'campaign_expense' LIMIT 1
              ), 0) AS signalAmountCents,
              ar.verdict, ar.confidence, ar.explanation, ar.facts, ar.model, ar.reviewed_at AS reviewedAt
       FROM signal_ai_review ar
       JOIN signal s ON s.id = ar.signal_id
       JOIN rule_run rr ON rr.id = s.rule_run_id
       WHERE (? IS NULL OR ar.verdict = ?) AND (? IS NULL OR rr.rule = ?)
         AND ar.reviewed_at = (SELECT max(x.reviewed_at) FROM signal_ai_review x WHERE x.signal_id = ar.signal_id)
       ORDER BY ${VERDICT_ORDER}, signalAmountCents DESC
       LIMIT ? OFFSET ?`
    )
    .all(opts.verdict ?? null, opts.verdict ?? null, opts.rule ?? null, opts.rule ?? null, limit, offset) as Array<{
      signalId: number; rule: string; signalExplanation: string; signalAmountCents: number;
      verdict: string; confidence: string | null; explanation: string; facts: string | null;
      model: string; reviewedAt: string;
    }>;
  if (rows.length === 0) return [];

  const cycleIds = rows.filter((r) => r.rule === "circular_donations").map((r) => r.signalId);
  const graphIdsBySignal = new Map<number, string[]>();
  if (cycleIds.length > 0) {
    const ph = cycleIds.map(() => "?").join(", ");
    for (const row of await db().prepare(
        `SELECT sa.signal_id AS signalId,
                CASE WHEN sa.type = 'person' THEN p.cpf ELSE c.cnpj END AS cpfCnpj
         FROM signal_actor sa
         LEFT JOIN people p ON sa.type = 'person' AND p.id = sa.actor_id
         LEFT JOIN companies c ON sa.type = 'company' AND c.id = sa.actor_id
         WHERE sa.signal_id IN (${ph})`
      )
      .all(...cycleIds) as Array<{ signalId: number; cpfCnpj: string | null }>) {
      if (!row.cpfCnpj) continue;
      const list = graphIdsBySignal.get(row.signalId) ?? [];
      list.push(row.cpfCnpj);
      graphIdsBySignal.set(row.signalId, list);
    }
  }

  return rows.map((r): AiReviewRow => {
    let facts: string[] = [];
    try {
      const parsed = JSON.parse(r.facts ?? "[]");
      if (Array.isArray(parsed)) facts = parsed.map((f) => String(f));
    } catch {
      facts = [];
    }
    return {
      signalId: r.signalId,
      rule: r.rule,
      ruleLabel: RULE_LABEL[r.rule] ?? r.rule,
      signalExplanation: r.signalExplanation,
      signalAmountCents: r.signalAmountCents,
      verdict: r.verdict as AiVerdict,
      confidence: r.confidence,
      explanation: r.explanation,
      facts,
      model: r.model,
      reviewedAt: r.reviewedAt,
      graphIds: graphIdsBySignal.get(r.signalId) ?? null,
    };
  });
}

export type PoliticianNetworkNode = {
  personId: number;
  label: string;
  amountCents: number; // amount of this edge
  photoUrl: string | null;
};

export type PoliticianNetworkBranch = {
  node: PoliticianNetworkNode;
  children: PoliticianNetworkNode[]; // depth 2
};

export type PoliticianDonationNetwork = {
  donatedTo: PoliticianNetworkBranch[]; // right side, depth 1 + 2
  receivedFrom: PoliticianNetworkBranch[]; // left side, depth 1 + 2
};

const MAX_PER_LEVEL = 6;

async function politicianDonationEdges(
  personId: number,
  direction: "donated_to" | "received_from"
): Promise<PoliticianNetworkNode[]> {
  const sql = direction === "donated_to"
    ? `SELECT co.person_id AS personId, coalesce(p2.canonical_name, '(sem nome)') AS label,
              sum(d.amount_cents) AS amountCents
       FROM campaign_donation d
       JOIN campaign_org co ON co.id = d.campaign_org_id
       JOIN people p2 ON p2.id = co.person_id
       WHERE d.donor_person_id = ? AND co.person_id != ?
       GROUP BY co.person_id, p2.canonical_name ORDER BY sum(d.amount_cents) DESC LIMIT ?`
    : `SELECT d.donor_person_id AS personId, coalesce(p2.canonical_name, '(sem nome)') AS label,
              sum(d.amount_cents) AS amountCents
       FROM campaign_donation d
       JOIN campaign_org co ON co.id = d.campaign_org_id
       JOIN people p2 ON p2.id = d.donor_person_id
       WHERE co.person_id = ? AND d.donor_person_id IS NOT NULL AND d.donor_person_id != ?
       GROUP BY d.donor_person_id, p2.canonical_name ORDER BY sum(d.amount_cents) DESC LIMIT ?`;
  const rows = await db().prepare(sql).all(personId, personId, MAX_PER_LEVEL) as Array<
    Omit<PoliticianNetworkNode, "photoUrl">
  >;
  return rows.map((r) => ({ ...r, photoUrl: null }));
}

export async function getPoliticianDonationNetwork(personId: number): Promise<PoliticianDonationNetwork> {
  const build = async (direction: "donated_to" | "received_from"): Promise<PoliticianNetworkBranch[]> => {
    const edges = await politicianDonationEdges(personId, direction);
    return Promise.all(
      edges.map(async (node) => ({
        node,
        children: (await politicianDonationEdges(node.personId, direction)).filter((c) => c.personId !== personId),
      }))
    );
  };

  const [donatedTo, receivedFrom] = await Promise.all([
    build("donated_to"),
    build("received_from"),
  ]);

  const allIds = [
    ...donatedTo.flatMap((b) => [b.node.personId, ...b.children.map((c) => c.personId)]),
    ...receivedFrom.flatMap((b) => [b.node.personId, ...b.children.map((c) => c.personId)]),
  ];
  const photoUrls = await batchPhotoUrls(allIds);
  const patch = (n: PoliticianNetworkNode) => {
    n.photoUrl = photoUrls.get(n.personId) ?? null;
  };
  for (const b of [...donatedTo, ...receivedFrom]) {
    patch(b.node);
    b.children.forEach(patch);
  }

  return { donatedTo, receivedFrom };
}

export type SupplierPartnerRow = {
  personId: number;
  personName: string | null;
  companyCnpj: string;
  companyName: string | null;
  partnerRole: string | null;
  partnerSince: string | null;
  paymentsTotalCents: number;
  paymentsCount: number;
  payerCandidacies: number;
  paidBySelf: boolean;
};

export type SupplierPartnerFilter = "all" | "self" | "others";

export async function getSupplierPartnerSummary(): Promise<{
  total: number;
  self: number;
  others: number;
  totalCents: number;
}> {
  if (!await hasTable("candidate_supplier_partner")) return { total: 0, self: 0, others: 0, totalCents: 0 };
  const row = await db().prepare(
      `SELECT count(*) AS total,
              coalesce(sum(paid_by_self), 0) AS self,
              coalesce(sum(payments_total_cents), 0) AS totalCents
       FROM candidate_supplier_partner`
    )
    .get() as { total: number; self: number; totalCents: number };
  return { total: row.total, self: row.self, others: row.total - row.self, totalCents: row.totalCents };
}

export async function getSupplierPartnerCount(opts: { filter?: SupplierPartnerFilter; q?: string }): Promise<number> {
  if (!await hasTable("candidate_supplier_partner")) return 0;
  const { where, args } = supplierPartnerWhere(opts);
  return (
    await db().prepare(
        `SELECT count(*) AS n
         FROM candidate_supplier_partner csp
         JOIN people p ON p.id = csp.person_id
         JOIN companies c ON c.id = csp.company_id
         LEFT JOIN company_registry cr ON cr.company_id = c.id
         ${where}`
      )
      .get(...args) as { n: number }
  ).n;
}

function supplierPartnerWhere(opts: { filter?: SupplierPartnerFilter; q?: string }): {
  where: string;
  args: unknown[];
} {
  const clauses: string[] = [];
  const args: unknown[] = [];
  if (opts.filter === "self") clauses.push("csp.paid_by_self = 1");
  if (opts.filter === "others") clauses.push("csp.paid_by_self = 0");
  const q = opts.q?.trim();
  if (q) {
    clauses.push("(p.canonical_name ILIKE ? OR coalesce(cr.legal_name, c.legal_name) ILIKE ?)");
    args.push(`%${q}%`, `%${q}%`);
  }
  return { where: clauses.length ? `WHERE ${clauses.join(" AND ")}` : "", args };
}

export async function getSupplierPartners(opts: {
  filter?: SupplierPartnerFilter;
  q?: string;
  limit?: number;
  offset?: number;
}): Promise<SupplierPartnerRow[]> {
  if (!await hasTable("candidate_supplier_partner")) return [];
  const limit = opts.limit ?? 40;
  const offset = opts.offset ?? 0;
  const { where, args } = supplierPartnerWhere(opts);
  const rows = await db().prepare(
      `SELECT csp.person_id AS personId, p.canonical_name AS personName,
              c.cnpj AS companyCnpj, coalesce(cr.legal_name, c.legal_name) AS companyName,
              csp.partner_role AS partnerRole, csp.partner_since AS partnerSince,
              csp.payments_total_cents AS paymentsTotalCents, csp.payments_count AS paymentsCount,
              csp.payer_candidacies AS payerCandidacies, csp.paid_by_self AS paidBySelf
       FROM candidate_supplier_partner csp
       JOIN people p ON p.id = csp.person_id
       JOIN companies c ON c.id = csp.company_id
       LEFT JOIN company_registry cr ON cr.company_id = c.id
       ${where}
       ORDER BY csp.payments_total_cents DESC
       LIMIT ? OFFSET ?`
    )
    .all(...args, limit, offset) as Array<Record<string, unknown>>;
  return rows.map((r) => ({
    personId: r.personId as number,
    personName: (r.personName as string) ?? null,
    companyCnpj: r.companyCnpj as string,
    companyName: (r.companyName as string) ?? null,
    partnerRole: (r.partnerRole as string) ?? null,
    partnerSince: (r.partnerSince as string) ?? null,
    paymentsTotalCents: (r.paymentsTotalCents as number) ?? 0,
    paymentsCount: (r.paymentsCount as number) ?? 0,
    payerCandidacies: (r.payerCandidacies as number) ?? 0,
    paidBySelf: !!r.paidBySelf,
  }));
}

export async function getPersonSupplierPartners(personId: number): Promise<SupplierPartnerRow[]> {
  if (!await hasTable("candidate_supplier_partner")) return [];
  const rows = await db().prepare(
      `SELECT csp.person_id AS personId, p.canonical_name AS personName,
              c.cnpj AS companyCnpj, coalesce(cr.legal_name, c.legal_name) AS companyName,
              csp.partner_role AS partnerRole, csp.partner_since AS partnerSince,
              csp.payments_total_cents AS paymentsTotalCents, csp.payments_count AS paymentsCount,
              csp.payer_candidacies AS payerCandidacies, csp.paid_by_self AS paidBySelf
       FROM candidate_supplier_partner csp
       JOIN people p ON p.id = csp.person_id
       JOIN companies c ON c.id = csp.company_id
       LEFT JOIN company_registry cr ON cr.company_id = c.id
       WHERE csp.person_id = ?
       ORDER BY csp.paid_by_self DESC, csp.payments_total_cents DESC`
    )
    .all(personId) as Array<Record<string, unknown>>;
  return rows.map((r) => ({
    personId: r.personId as number,
    personName: (r.personName as string) ?? null,
    companyCnpj: r.companyCnpj as string,
    companyName: (r.companyName as string) ?? null,
    partnerRole: (r.partnerRole as string) ?? null,
    partnerSince: (r.partnerSince as string) ?? null,
    paymentsTotalCents: (r.paymentsTotalCents as number) ?? 0,
    paymentsCount: (r.paymentsCount as number) ?? 0,
    payerCandidacies: (r.payerCandidacies as number) ?? 0,
    paidBySelf: !!r.paidBySelf,
  }));
}

export const DISCOURSE_GROUP_CATEGORIES = [
  "lgbtfobia", "racismo", "misoginia", "capacitismo", "xenofobia", "regionalismo",
  "aporofobia", "gordofobia", "antissemitismo", "intolerancia_religiosa", "etarismo_saude",
] as const;
export const DISCOURSE_OTHER_CATEGORIES = ["desumanizacao", "xingamento_pessoal"] as const;
export type DiscourseCategory =
  | (typeof DISCOURSE_GROUP_CATEGORIES)[number]
  | (typeof DISCOURSE_OTHER_CATEGORIES)[number];
export type DiscourseSeverity = "high" | "medium" | "low";

export type DiscourseSignal = {
  postId: number;
  handle: string;
  personId: number | null;
  personName: string | null;
  party: string | null;
  state: string | null;
  kind: string;
  text: string;
  url: string | null;
  postedAt: string | null;
  matchedTerms: string[];
  severity: DiscourseSeverity | null;
  categories: string[];
  quote: string | null;
  explanation: string | null;
  replyToHandle: string | null;
};

function discourseWhere(opts: {
  category?: string;
  severity?: string;
  group?: boolean;
  handle?: string;
  q?: string;
  personId?: number;
}): { where: string; args: unknown[] } {
  const clauses = ["r.is_offensive = 1"];
  const args: unknown[] = [];
  if (opts.personId != null) {
    clauses.push("a.person_id = ?");
    args.push(opts.personId);
  }
  if (opts.category) {
    clauses.push("r.categories LIKE ?");
    args.push(`%"${opts.category}"%`);
  } else if (opts.group) {
    clauses.push(`(${DISCOURSE_GROUP_CATEGORIES.map(() => "r.categories LIKE ?").join(" OR ")})`);
    args.push(...DISCOURSE_GROUP_CATEGORIES.map((c) => `%"${c}"%`));
  }
  if (opts.severity && ["high", "medium", "low"].includes(opts.severity)) {
    clauses.push("r.severity = ?");
    args.push(opts.severity);
  }
  const h = opts.handle?.trim().replace(/^@/, "").toLowerCase();
  if (h) {
    clauses.push("a.handle = ?");
    args.push(h);
  }
  const q = opts.q?.trim();
  if (q) {
    clauses.push("(p.text LIKE ? OR pe.canonical_name LIKE ? OR a.handle LIKE ?)");
    args.push(`%${q}%`, `%${normalizeName(q)}%`, `%${q.toLowerCase()}%`);
  }
  return { where: `WHERE ${clauses.join(" AND ")}`, args };
}

const DISCOURSE_FROM = `
  FROM social_post_review r
  JOIN social_post p ON p.id = r.social_post_id
  JOIN social_account a ON a.id = p.social_account_id
  LEFT JOIN people pe ON pe.id = a.person_id`;

export async function getDiscourseSummary(): Promise<{
  reviewed: number;
  total: number;
  accounts: number;
  bySeverity: Record<string, number>;
  byCategory: Record<string, number>;
}> {
  const empty = { reviewed: 0, total: 0, accounts: 0, bySeverity: {}, byCategory: {} };
  if (!await hasTable("social_post_review")) return empty;
  const reviewed = (await db().prepare("SELECT count(*) AS n FROM social_post_review").get() as { n: number }).n;
  const total = (
    await db().prepare("SELECT count(*) AS n FROM social_post_review WHERE is_offensive = 1").get() as { n: number }
  ).n;
  const accounts = (
    await db().prepare(
        `SELECT count(DISTINCT p.social_account_id) AS n
         FROM social_post_review r JOIN social_post p ON p.id = r.social_post_id
         WHERE r.is_offensive = 1`
      )
      .get() as { n: number }
  ).n;
  const bySeverity: Record<string, number> = {};
  for (const row of await db().prepare("SELECT severity, count(*) AS n FROM social_post_review WHERE is_offensive = 1 GROUP BY severity")
    .all() as Array<{ severity: string; n: number }>) {
    if (row.severity) bySeverity[row.severity] = row.n;
  }
  const byCategory: Record<string, number> = {};
  for (const row of await db().prepare("SELECT categories FROM social_post_review WHERE is_offensive = 1")
    .all() as Array<{ categories: string }>) {
    try {
      for (const c of JSON.parse(row.categories) as string[]) byCategory[c] = (byCategory[c] ?? 0) + 1;
    } catch {
      /* skip */
    }
  }
  return { reviewed, total, accounts, bySeverity, byCategory };
}

export async function getDiscourseCount(opts: {
  category?: string;
  severity?: string;
  group?: boolean;
  handle?: string;
  q?: string;
  personId?: number;
}): Promise<number> {
  if (!await hasTable("social_post_review")) return 0;
  const { where, args } = discourseWhere(opts);
  return (
    await db().prepare(`SELECT count(*) AS n ${DISCOURSE_FROM} ${where}`).get(...args) as { n: number }
  ).n;
}

const DISCOURSE_SEVERITY_RANK = "CASE r.severity WHEN 'high' THEN 0 WHEN 'medium' THEN 1 ELSE 2 END";

export async function getDiscourseSignals(opts: {
  category?: string;
  severity?: string;
  group?: boolean;
  handle?: string;
  q?: string;
  personId?: number;
  limit?: number;
  offset?: number;
}): Promise<DiscourseSignal[]> {
  if (!await hasTable("social_post_review")) return [];
  const limit = opts.limit ?? 30;
  const offset = opts.offset ?? 0;
  const { where, args } = discourseWhere(opts);
  const rows = await db().prepare(
      `SELECT p.id AS postId, a.handle AS handle, a.person_id AS personId,
              pe.canonical_name AS personName,
              (SELECT ph.party_abbr FROM politician_history ph
                 WHERE ph.person_id = a.person_id AND ph.result LIKE 'ELEITO%'
                 ORDER BY ph.year DESC LIMIT 1) AS party,
              (SELECT ph.state FROM politician_history ph
                 WHERE ph.person_id = a.person_id AND ph.result LIKE 'ELEITO%'
                 ORDER BY ph.year DESC LIMIT 1) AS state,
              p.kind AS kind, p.text AS text, p.url AS url, p.posted_at AS postedAt,
              p.matched_terms AS matchedTerms, p.reply_to_handle AS replyToHandle,
              r.severity AS severity, r.categories AS categories, r.quote AS quote,
              r.explanation AS explanation
       ${DISCOURSE_FROM}
       ${where}
       ORDER BY ${DISCOURSE_SEVERITY_RANK}, p.posted_at DESC, p.id DESC
       LIMIT ? OFFSET ?`
    )
    .all(...args, limit, offset) as Array<Record<string, unknown>>;
  return rows.map((r) => ({
    postId: r.postId as number,
    handle: r.handle as string,
    personId: (r.personId as number) ?? null,
    personName: (r.personName as string) ?? null,
    party: (r.party as string) ?? null,
    state: (r.state as string) ?? null,
    kind: r.kind as string,
    text: r.text as string,
    url: (r.url as string) ?? null,
    postedAt: (r.postedAt as string) ?? null,
    matchedTerms: safeJsonArray(r.matchedTerms as string),
    severity: (r.severity as DiscourseSeverity) ?? null,
    categories: safeJsonArray(r.categories as string),
    quote: (r.quote as string) ?? null,
    explanation: (r.explanation as string) ?? null,
    replyToHandle: (r.replyToHandle as string) ?? null,
  }));
}

// Keep in sync with CATEGORIES in elosys/rules/disproportionate_expense.py
const EXPENSE_CATEGORY_SPELLINGS: Record<string, string[]> = {
  CANETA: ["CANETA"],
  LAPIS: ["LAPIS", "LÁPIS"],
  LAPISEIRA: ["LAPISEIRA"],
  BORRACHA: ["BORRACHA"],
  APONTADOR: ["APONTADOR"],
  ADESIVO: ["ADESIVO"],
  CRACHA: ["CRACHA", "CRACHÁ"],
  ETIQUETA: ["ETIQUETA"],
  CLIPS: ["CLIPS"],
  GRAMPO: ["GRAMPO"],
  GRAMPEADOR: ["GRAMPEADOR"],
  REGUA: ["REGUA", "RÉGUA"],
  "BLOCO DE ANOTA": ["BLOCO DE ANOTA"],
  ENVELOPE: ["ENVELOPE"],
  "MARCADOR DE TEXTO": ["MARCADOR DE TEXTO"],
  PRANCHETA: ["PRANCHETA"],
  PERFURADOR: ["PERFURADOR"],
  ELASTICO: ["ELASTICO", "ELÁSTICO"],
};

export const EXPENSE_CATEGORIES = Object.keys(EXPENSE_CATEGORY_SPELLINGS);

export async function getDisproportionateExpenseCount(): Promise<number> {
  if (!(await hasTable("signal"))) return 0;
  try {
    const row = (await db()
      .prepare(
        `SELECT count(*) AS n FROM signal s
         JOIN rule_run rr ON rr.id = s.rule_run_id
         WHERE rr.rule = 'disproportionate_expense'`
      )
      .get()) as { n: number } | null;
    return row?.n ?? 0;
  } catch {
    return 0;
  }
}


export type ExpenseCategoryRow = {
  personId: number;
  name: string | null;
  photoUrl: string | null;
  office: string | null;
  state: string | null;
  categoryCents: number;
  categoryCount: number;
  revenueCents: number;
  /** null when revenueCents is 0 */
  sharePct: number | null;
  /** average sharePct of other same office+state candidates; null without peers */
  peerAvgSharePct: number | null;
  peerCount: number;
};

export type ExpenseCategoryPage = { rows: ExpenseCategoryRow[]; total: number };

// Full-table LIKE scan takes tens of seconds; cache per (category, year) since the DB is read-only
const expenseCategoryRankingCache = new Map<string, Array<Record<string, unknown>>>();

export async function getExpenseCategoryRanking(opts: {
  /** undefined = all categories */
  category?: string;
  /** undefined = all years */
  year?: number;
  limit?: number;
  offset?: number;
}): Promise<ExpenseCategoryPage> {
  const spellings = opts.category != null
    ? EXPENSE_CATEGORY_SPELLINGS[opts.category]
    : Object.values(EXPENSE_CATEGORY_SPELLINGS).flat();
  if (!spellings) return { rows: [], total: 0 };
  const limit = opts.limit ?? 50;
  const offset = opts.offset ?? 0;

  const cacheKey = `${opts.category ?? "*"}|${opts.year ?? "*"}`;
  let allRows = expenseCategoryRankingCache.get(cacheKey);
  if (!allRows) {
    const likeClause = spellings.map(() => "description LIKE ?").join(" OR ");
    const likeArgs = spellings.map((s) => `%${s}%`);
    const expenseYearClause = opts.year != null ? " AND year = ?" : "";
    const donationYearClause = opts.year != null ? " AND year = ?" : "";
    const yearArgs = opts.year != null ? [opts.year] : [];

    allRows = await db().prepare(
        `WITH matched_expense AS MATERIALIZED (
           SELECT campaign_org_id, amount_cents
           FROM campaign_expense
           WHERE (${likeClause})${expenseYearClause}
         ),
         matched_donation AS MATERIALIZED (
           SELECT campaign_org_id, amount_cents
           FROM campaign_donation
           WHERE 1=1${donationYearClause}
         ),
         cat_spend AS (
           SELECT co.person_id AS personId, sum(m.amount_cents) AS categoryCents, count(*) AS categoryCount,
                  co.office AS office, co.state AS state
           FROM matched_expense m JOIN campaign_org co ON co.id = m.campaign_org_id
           WHERE co.person_id IS NOT NULL
           GROUP BY co.person_id, co.office, co.state
         ),
         revenue AS (
           SELECT co.person_id AS personId, coalesce(sum(d.amount_cents), 0) AS revenueCents
           FROM matched_donation d JOIN campaign_org co ON co.id = d.campaign_org_id
           WHERE co.person_id IS NOT NULL
           GROUP BY co.person_id
         ),
         share AS (
           SELECT cs.personId, cs.categoryCents, cs.categoryCount, cs.office, cs.state,
                  coalesce(r.revenueCents, 0) AS revenueCents,
                  CASE WHEN coalesce(r.revenueCents, 0) > 0
                       THEN (cs.categoryCents * 100.0 / r.revenueCents) END AS sharePct
           FROM cat_spend cs LEFT JOIN revenue r ON r.personId = cs.personId
         ),
         -- group totals so each row can exclude itself from its peer average
         peer_group AS (
           SELECT office, state, sum(sharePct) AS sumSharePct, count(*) AS n
           FROM share WHERE sharePct IS NOT NULL
           GROUP BY office, state
         )
         SELECT s.personId, p.canonical_name AS name, s.office, s.state,
                s.categoryCents, s.categoryCount, s.revenueCents, s.sharePct,
                CASE
                  WHEN s.sharePct IS NOT NULL AND pg.n > 1 THEN (pg.sumSharePct - s.sharePct) / (pg.n - 1)
                  WHEN s.sharePct IS NULL AND pg.n > 0 THEN pg.sumSharePct / pg.n
                END AS peerAvgSharePct,
                CASE WHEN s.sharePct IS NOT NULL THEN coalesce(pg.n, 1) - 1 ELSE coalesce(pg.n, 0) END AS peerCount
         FROM share s
         JOIN people p ON p.id = s.personId
         LEFT JOIN peer_group pg ON pg.office = s.office AND pg.state = s.state
         ORDER BY s.categoryCents DESC`
      )
      .all(...likeArgs, ...yearArgs, ...yearArgs) as Array<Record<string, unknown>>;
    expenseCategoryRankingCache.set(cacheKey, allRows);
  }

  const total = allRows.length;
  const pageRows = allRows.slice(offset, offset + limit);
  const photoUrls = await batchPhotoUrls(pageRows.map((r) => r.personId as number));
  return {
    total,
    rows: pageRows.map((r) => ({
      personId: r.personId as number,
      name: (r.name as string) ?? null,
      photoUrl: photoUrls.get(r.personId as number) ?? null,
      office: (r.office as string) ?? null,
      state: (r.state as string) ?? null,
      categoryCents: r.categoryCents as number,
      categoryCount: r.categoryCount as number,
      revenueCents: r.revenueCents as number,
      sharePct: (r.sharePct as number) ?? null,
      peerAvgSharePct: (r.peerAvgSharePct as number) ?? null,
      peerCount: (r.peerCount as number) ?? 0,
    })),
  };
}

export type ExpenseCategoryDetailRow = {
  id: number;
  description: string;
  amountCents: number;
  year: number;
  provenance: Provenance;
};

export async function getPersonCategoryExpenseDetail(
  personId: number,
  category: string | undefined,
  year: number | undefined
): Promise<ExpenseCategoryDetailRow[]> {
  const spellings = category != null
    ? EXPENSE_CATEGORY_SPELLINGS[category]
    : Object.values(EXPENSE_CATEGORY_SPELLINGS).flat();
  if (!spellings) return [];
  const likeClause = spellings.map(() => "t.description LIKE ?").join(" OR ");
  const likeArgs = spellings.map((s) => `%${s}%`);
  const yearClause = year != null ? " AND t.year = ?" : "";
  const yearArgs = year != null ? [year] : [];

  const rows = await db().prepare(
      `SELECT t.id, t.description, t.amount_cents AS amountCents, t.year, ${PROVENANCE_COLUMNS}
       FROM campaign_expense t JOIN campaign_org co ON co.id = t.campaign_org_id
       ${PROVENANCE_JOIN}
       WHERE co.person_id = ? AND (${likeClause})${yearClause}
       ORDER BY t.amount_cents DESC`
    )
    .all(personId, ...likeArgs, ...yearArgs) as Array<Record<string, unknown>>;

  return rows.map((r) => ({
    id: r.id as number,
    description: r.description as string,
    amountCents: r.amountCents as number,
    year: r.year as number,
    provenance: pickProvenance(r),
  }));
}

function safeJsonArray(s: string | null): string[] {
  if (!s) return [];
  try {
    const v = JSON.parse(s);
    return Array.isArray(v) ? (v as string[]) : [];
  } catch {
    return [];
  }
}

export type SharedDonorRow = {
  donorCpfCnpj: string;
  donorName: string;
  amount1Cents: number;
  amount2Cents: number;
  totalCents: number;
  count1: number;
  count2: number;
};

export type SharedSupplierRow = {
  supplierCpfCnpj: string;
  supplierName: string;
  amount1Cents: number;
  amount2Cents: number;
  totalCents: number;
  count1: number;
  count2: number;
};

export type CandidateComparisonProfile = {
  header: PersonHeader;
  photoUrl: string | null;
  finance: FinanceSummary;
  declaredAssetsTotalCents: number;
  declaredAssetsLatestYear: number | null;
  signalsCount: number;
  signals: Signal[];
};

export type ComparisonResult = {
  candidate1: CandidateComparisonProfile;
  candidate2: CandidateComparisonProfile;
  sharedDonors: SharedDonorRow[];
  sharedSuppliers: SharedSupplierRow[];
  totalSharedDonors: number;
  totalSharedSuppliers: number;
  sharedDonorsTotalCents: number;
  sharedSuppliersTotalCents: number;
};

export async function getSharedDonors(personId1: number, personId2: number, limit = 50): Promise<SharedDonorRow[]> {
  const sql = `
    SELECT
      d1.donor_cpf_cnpj,
      COALESCE(MAX(d1.donor_name), MAX(d2.donor_name)) AS donor_name,
      SUM(d1.amount_cents) AS amount1_cents,
      SUM(d2.amount_cents) AS amount2_cents,
      COUNT(DISTINCT d1.id) AS count1,
      COUNT(DISTINCT d2.id) AS count2
    FROM campaign_donation d1
    JOIN campaign_org co1 ON co1.id = d1.campaign_org_id AND co1.person_id = ?
    JOIN campaign_donation d2 ON d1.donor_cpf_cnpj = d2.donor_cpf_cnpj
    JOIN campaign_org co2 ON co2.id = d2.campaign_org_id AND co2.person_id = ?
    WHERE d1.donor_cpf_cnpj IS NOT NULL AND d1.donor_cpf_cnpj != ''
    GROUP BY d1.donor_cpf_cnpj
    ORDER BY (SUM(d1.amount_cents) + SUM(d2.amount_cents)) DESC
    LIMIT ?
  `;
  const rows = (await db().prepare(sql).all(personId1, personId2, limit)) as Array<Record<string, unknown>>;
  return rows.map((r) => {
    const a1 = Number(r.amount1_cents) || 0;
    const a2 = Number(r.amount2_cents) || 0;
    return {
      donorCpfCnpj: (r.donor_cpf_cnpj as string) ?? "",
      donorName: (r.donor_name as string) ?? "Doador não identificado",
      amount1Cents: a1,
      amount2Cents: a2,
      totalCents: a1 + a2,
      count1: Number(r.count1) || 0,
      count2: Number(r.count2) || 0,
    };
  });
}

export async function getSharedSuppliers(personId1: number, personId2: number, limit = 50): Promise<SharedSupplierRow[]> {
  const sql = `
    SELECT
      e1.supplier_cpf_cnpj,
      COALESCE(MAX(e1.supplier_name), MAX(e2.supplier_name)) AS supplier_name,
      SUM(e1.amount_cents) AS amount1_cents,
      SUM(e2.amount_cents) AS amount2_cents,
      COUNT(DISTINCT e1.id) AS count1,
      COUNT(DISTINCT e2.id) AS count2
    FROM campaign_expense e1
    JOIN campaign_org co1 ON co1.id = e1.campaign_org_id AND co1.person_id = ?
    JOIN campaign_expense e2 ON e1.supplier_cpf_cnpj = e2.supplier_cpf_cnpj
    JOIN campaign_org co2 ON co2.id = e2.campaign_org_id AND co2.person_id = ?
    WHERE e1.supplier_cpf_cnpj IS NOT NULL AND e1.supplier_cpf_cnpj != ''
    GROUP BY e1.supplier_cpf_cnpj
    ORDER BY (SUM(e1.amount_cents) + SUM(e2.amount_cents)) DESC
    LIMIT ?
  `;
  const rows = (await db().prepare(sql).all(personId1, personId2, limit)) as Array<Record<string, unknown>>;
  return rows.map((r) => {
    const a1 = Number(r.amount1_cents) || 0;
    const a2 = Number(r.amount2_cents) || 0;
    return {
      supplierCpfCnpj: (r.supplier_cpf_cnpj as string) ?? "",
      supplierName: (r.supplier_name as string) ?? "Fornecedor não identificado",
      amount1Cents: a1,
      amount2Cents: a2,
      totalCents: a1 + a2,
      count1: Number(r.count1) || 0,
      count2: Number(r.count2) || 0,
    };
  });
}

export async function getCandidateComparisonProfile(personId: number): Promise<CandidateComparisonProfile | null> {
  const [header, photoUrl, finance, assetsData, signalsData] = await Promise.all([
    getPersonHeader(personId),
    getPersonPhotoUrl(personId),
    getPersonFinance(personId),
    getPersonAssets(personId),
    getPersonSignals(personId, 10),
  ]);

  if (!header) return null;

  const latestAssets = assetsData.declaredAssetsByYear[assetsData.declaredAssetsByYear.length - 1];

  return {
    header,
    photoUrl,
    finance,
    declaredAssetsTotalCents: latestAssets?.totalCents ?? 0,
    declaredAssetsLatestYear: latestAssets?.year ?? null,
    signalsCount: signalsData.signalsCount,
    signals: signalsData.signals,
  };
}

export async function getComparisonData(personId1: number, personId2: number): Promise<ComparisonResult | null> {
  const [c1, c2, sharedDonors, sharedSuppliers] = await Promise.all([
    getCandidateComparisonProfile(personId1),
    getCandidateComparisonProfile(personId2),
    getSharedDonors(personId1, personId2, 50),
    getSharedSuppliers(personId1, personId2, 50),
  ]);

  if (!c1 || !c2) return null;

  return {
    candidate1: c1,
    candidate2: c2,
    sharedDonors,
    sharedSuppliers,
    totalSharedDonors: sharedDonors.length,
    totalSharedSuppliers: sharedSuppliers.length,
    sharedDonorsTotalCents: sharedDonors.reduce((acc, d) => acc + d.totalCents, 0),
    sharedSuppliersTotalCents: sharedSuppliers.reduce((acc, s) => acc + s.totalCents, 0),
  };
}


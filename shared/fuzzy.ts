// Zero-dependency tokenized bounded Damerau-Levenshtein + prefix matcher (D12).
// Shared identically between the Expo UI and Cloud Functions Agent API.

export const FUZZY_MIN_TOKEN_SCORE = 0.55;
export const FUZZY_MIN_RESULT_SCORE = 0.6;
export const FUZZY_EXACT_MATCH_THRESHOLD = 0.97;
export const FUZZY_CLEAR_WINNER_SCORE = 0.85;
export const FUZZY_CLEAR_WINNER_MARGIN = 0.15;

export interface FuzzySearchMatch<T extends { name: string }> {
  item: T;
  score: number;
  matchedTokens: string[];
}

export interface FuzzySearchOptions {
  limit?: number;
  minScore?: number;
}

export function normalizeText(input: string): string {
  return input
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function tokenize(input: string): string[] {
  const normalized = normalizeText(input);
  return normalized.length === 0 ? [] : normalized.split(" ");
}

function singularStem(token: string): string {
  return token.length >= 4 && token.endsWith("s") ? token.slice(0, -1) : token;
}

/**
 * Bounded Optimal String Alignment (restricted Damerau-Levenshtein) distance.
 * Adjacent transpositions count as distance 1. Returns maxDist + 1 if exceeded.
 */
export function damerauLevenshteinBounded(a: string, b: string, maxDist: number): number {
  const lenA = a.length;
  const lenB = b.length;
  if (Math.abs(lenA - lenB) > maxDist) {
    return maxDist + 1;
  }
  if (a === b) {
    return 0;
  }

  const dp: number[][] = Array.from({ length: lenA + 1 }, () => new Array<number>(lenB + 1).fill(0));
  for (let i = 0; i <= lenA; i++) dp[i][0] = i;
  for (let j = 0; j <= lenB; j++) dp[0][j] = j;

  for (let i = 1; i <= lenA; i++) {
    let rowMin = Number.POSITIVE_INFINITY;
    for (let j = 1; j <= lenB; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let val = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        val = Math.min(val, dp[i - 2][j - 2] + 1);
      }
      dp[i][j] = val;
      if (val < rowMin) rowMin = val;
    }
    if (rowMin > maxDist) {
      return maxDist + 1;
    }
  }
  return dp[lenA][lenB];
}

export function tokenScore(queryToken: string, itemToken: string): number {
  if (queryToken === itemToken) return 1.0;
  if (singularStem(queryToken) === singularStem(itemToken)) return 0.97;
  if (queryToken.length >= 2 && itemToken.startsWith(queryToken)) {
    return 0.9 + 0.08 * (queryToken.length / itemToken.length);
  }
  if (queryToken.length >= 3 && itemToken.includes(queryToken)) return 0.8;

  const maxDist = queryToken.length >= 6 ? 2 : queryToken.length >= 3 ? 1 : 0;
  if (maxDist === 0) return 0;

  let best = 0;
  const fullDist = damerauLevenshteinBounded(queryToken, itemToken, maxDist);
  if (fullDist === 1) {
    best = 0.78;
  } else if (fullDist === 2 && queryToken.length >= 6) {
    // Slightly above 0.60 so single-word 2-char typos clear FUZZY_MIN_RESULT_SCORE
    best = 0.62;
  }

  if (itemToken.length > queryToken.length) {
    for (const prefixLen of [queryToken.length, queryToken.length + 1]) {
      if (prefixLen > itemToken.length) continue;
      const prefixDist = damerauLevenshteinBounded(
        queryToken,
        itemToken.slice(0, prefixLen),
        maxDist,
      );
      if (prefixDist === 1) {
        best = Math.max(best, 0.75);
      } else if (prefixDist === 2 && queryToken.length >= 6) {
        best = Math.max(best, 0.56);
      }
    }
  }
  return best;
}

export function scoreItemMatch(
  itemName: string,
  query: string,
  minScore = FUZZY_MIN_RESULT_SCORE,
): { score: number; matchedTokens: string[] } | null {
  const queryTokens = tokenize(query);
  const itemTokens = tokenize(itemName);
  if (queryTokens.length === 0 || itemTokens.length === 0) return null;

  let scoreSum = 0;
  const matchedTokens: string[] = [];
  const matchedIndices: number[] = [];

  for (const q of queryTokens) {
    let bestScore = 0;
    let bestToken = "";
    let bestIndex = -1;

    for (let j = 0; j < itemTokens.length; j++) {
      const s = tokenScore(q, itemTokens[j]);
      if (s > bestScore) {
        bestScore = s;
        bestToken = itemTokens[j];
        bestIndex = j;
      }
    }

    if (bestScore < FUZZY_MIN_TOKEN_SCORE) return null;
    scoreSum += bestScore;
    matchedTokens.push(bestToken);
    matchedIndices.push(bestIndex);
  }

  let score = scoreSum / queryTokens.length;
  const normItem = normalizeText(itemName);
  const normQuery = normalizeText(query);

  if (normItem.includes(normQuery)) {
    score += 0.04;
  }
  if (queryTokens.length >= 2) {
    const inOrder = matchedIndices.every((idx, i) => i === 0 || idx > matchedIndices[i - 1]);
    if (inOrder) score += 0.02;
  }
  score += 0.02 * Math.min(1, queryTokens.length / itemTokens.length);

  const clamped = Math.round(Math.min(1, Math.max(0, score)) * 10000) / 10000;
  if (clamped < minScore) return null;

  return { score: clamped, matchedTokens };
}

export function searchItemsFuzzy<T extends { name: string }>(
  items: readonly T[],
  query: string,
  options: FuzzySearchOptions = {},
): Array<FuzzySearchMatch<T>> {
  const minScore = options.minScore ?? FUZZY_MIN_RESULT_SCORE;
  const hits: Array<FuzzySearchMatch<T>> = [];

  for (const item of items) {
    const result = scoreItemMatch(item.name, query, minScore);
    if (result) {
      hits.push({ item, score: result.score, matchedTokens: result.matchedTokens });
    }
  }

  hits.sort((a, b) => b.score - a.score || a.item.name.localeCompare(b.item.name));
  return options.limit !== undefined ? hits.slice(0, Math.max(0, options.limit)) : hits;
}

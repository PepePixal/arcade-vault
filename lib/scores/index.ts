// Public score API, backed by Supabase. Components depend only on these async
// functions, never on the storage backend. Only signed-in players save scores;
// their player_name is always their profile username.
import { getCurrentPlayer } from "@/lib/auth";
import { createClient } from "@/lib/supabase/client";
import type { Database } from "@/lib/supabase/database.types";
import { normalizeName } from "./names";
import type { GameStats, GlobalRankingRow, NewScore, ScoreEntry } from "./types";

export type { GameStats, GlobalRankingRow, NewScore, ScoreEntry } from "./types";
export { NAME_MAX_LENGTH, normalizeName, sanitizeName } from "./names";

// Every game saves its scores in the single `scores` table, keyed by `game_id`
// (a foreign key to `games.id`). A game without a row in `games` has no scores.
type ScoreRow = Pick<
  Database["public"]["Tables"]["scores"]["Row"],
  "id" | "game_id" | "player_name" | "score" | "level" | "created_at"
>;

const SCORE_COLUMNS = "id, game_id, player_name, score, level, created_at";

/** Maps a `scores` row to a ScoreEntry (`player_name` becomes `name`). */
function toScoreEntry(row: ScoreRow): ScoreEntry {
  return {
    id: row.id,
    gameId: row.game_id,
    name: row.player_name,
    score: row.score,
    level: row.level,
    createdAt: row.created_at,
  };
}

function byScoreDescThenOldest(a: ScoreEntry, b: ScoreEntry): number {
  if (b.score !== a.score) return b.score - a.score;
  return a.createdAt.localeCompare(b.createdAt);
}

/**
 * Saves the score for the signed-in player. Guests cannot save. The database
 * checks that user_id is the caller's and resets player_name to the username.
 */
export async function saveScore(entry: NewScore): Promise<ScoreEntry> {
  const player = await getCurrentPlayer();
  if (!player) throw new Error("Sign in to save scores");

  const { data, error } = await createClient()
    .from("scores")
    .insert({
      game_id: entry.gameId,
      user_id: player.userId,
      player_name: player.username,
      score: Math.max(0, Math.floor(entry.score)),
      level: Math.max(1, Math.floor(entry.level)),
    })
    .select(SCORE_COLUMNS)
    .single();
  if (error) throw error;

  return toScoreEntry(data);
}

export async function getGameScores(gameId: string, limit = 10): Promise<ScoreEntry[]> {
  const { data, error } = await createClient()
    .from("scores")
    .select(SCORE_COLUMNS)
    .eq("game_id", gameId)
    .order("score", { ascending: false })
    .order("created_at", { ascending: true })
    .limit(limit);
  if (error) throw error;

  return data.map(toScoreEntry);
}

export async function getGameStats(gameId: string): Promise<GameStats> {
  const supabase = createClient();
  const [count, top] = await Promise.all([
    supabase
      .from("scores")
      .select("id", { count: "exact", head: true })
      .eq("game_id", gameId),
    supabase
      .from("scores")
      .select("score")
      .eq("game_id", gameId)
      .order("score", { ascending: false })
      .limit(1),
  ]);
  if (count.error) throw count.error;
  if (top.error) throw top.error;

  const plays = count.count ?? 0;
  if (plays === 0) return { best: null, plays: 0 };
  return { best: top.data[0]?.score ?? null, plays };
}

/**
 * Ranks players over the given entries: per player (normalized name), the sum of
 * their best score in each game. Ties are broken by who reached that total
 * first, i.e. the earliest moment at which all of their per-game bests already
 * existed. Shared by the global and the daily ranking so the rule lives once.
 */
function rankPlayers(entries: ScoreEntry[], limit: number): GlobalRankingRow[] {
  // player -> gameId -> best entry
  const bests = new Map<string, Map<string, ScoreEntry>>();

  for (const entry of entries) {
    const name = normalizeName(entry.name);
    if (!name) continue;
    let perGame = bests.get(name);
    if (!perGame) {
      perGame = new Map();
      bests.set(name, perGame);
    }
    const current = perGame.get(entry.gameId);
    if (!current || byScoreDescThenOldest(entry, current) < 0) {
      perGame.set(entry.gameId, entry);
    }
  }

  const rows = [...bests.entries()].map(([name, perGame]) => {
    const entries = [...perGame.values()];
    return {
      name,
      total: entries.reduce((sum, e) => sum + e.score, 0),
      games: entries.length,
      reachedAt: entries.reduce((latest, e) => (e.createdAt > latest ? e.createdAt : latest), ""),
    };
  });

  rows.sort((a, b) => {
    if (b.total !== a.total) return b.total - a.total;
    return a.reachedAt.localeCompare(b.reachedAt);
  });

  return rows.slice(0, limit).map((r, i) => ({
    rank: i + 1,
    name: r.name,
    total: r.total,
    games: r.games,
  }));
}

// PostgREST caps a single response (1000 rows by default), so rankings read the
// table page by page to really rank every saved score.
const RANKING_PAGE_SIZE = 1000;

/** Every saved score across all games, optionally only those created since a date. */
async function fetchAllScores(since?: Date): Promise<ScoreEntry[]> {
  const supabase = createClient();
  const entries: ScoreEntry[] = [];

  for (let from = 0; ; from += RANKING_PAGE_SIZE) {
    let query = supabase.from("scores").select(SCORE_COLUMNS);
    if (since) query = query.gte("created_at", since.toISOString());

    const { data, error } = await query
      .order("created_at", { ascending: true })
      .order("id", { ascending: true })
      .range(from, from + RANKING_PAGE_SIZE - 1);
    if (error) throw error;

    entries.push(...data.map(toScoreEntry));
    if (data.length < RANKING_PAGE_SIZE) return entries;
  }
}

export async function getGlobalRanking(limit = 10): Promise<GlobalRankingRow[]> {
  return rankPlayers(await fetchAllScores(), limit);
}

/** Same ranking rule as the global one, over entries saved since 00:00 local time today. */
export async function getTodayRanking(limit = 5): Promise<GlobalRankingRow[]> {
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  return rankPlayers(await fetchAllScores(startOfToday), limit);
}

/** Latest saved scores across all games, newest first. */
export async function getRecentScores(limit = 7): Promise<ScoreEntry[]> {
  const { data, error } = await createClient()
    .from("scores")
    .select(SCORE_COLUMNS)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw error;

  return data.map(toScoreEntry);
}

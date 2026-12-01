// Pure helpers for the "Find me a game" panel (find-game.js). Nothing here
// talks to Firebase or the server, so it's unit tested on its own
// (../test/find-game.spec.js).

import { formatDayTime, formatDistance, plural, sportName } from "../assets/panel-helpers.js";
import { getEventDate, matchesTime } from "../login-and-registration/filters.js";

// Requests the player can tap to try the assistant.
export const EXAMPLES = [
  "Casual basketball near campus this weekend",
  "Soccer tonight, any level",
  "Something competitive I can join tomorrow",
];

// Some browsers put a narrow no-break space before "PM"; plain spaces are simpler to read and test.
const plainSpaces = (text) => text.replace(/\s+/g, " ");

/** "Tue, Dec 1, 2026, 12:40 PM": the current time for the assistant, in the browser's time zone. */
export function nowText(now = new Date()) {
  return plainSpaces(
    now.toLocaleString("en-US", {
      weekday: "short",
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
    }),
  );
}

/** "6:00 PM" */
function timeText(date) {
  return date.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
}

/**
 * A game as the assistant sees it: only what helps it choose, with times
 * already written out in the player's time zone. No player ids or exact
 * coordinates leave the page.
 *
 * @param {object} game  as events.js returns it, maybe with distanceKm
 * @param {"mi"|"km"} [units]
 */
export function gameForAi(game, units = "mi") {
  const start = getEventDate(game);
  const end = game.endTime instanceof Date ? game.endTime : null;
  const result = {
    id: game.id,
    sport: sportName(game.sportId),
    title: game.title || undefined,
    when: start ? plainSpaces(`${formatDayTime(start)}${end ? ` to ${timeText(end)}` : ""}`) : undefined,
    place: game.location?.name || undefined,
    address: game.location?.address || undefined,
    skill: game.skillLevel === "competitive" ? "competitive" : "casual",
    spotsLeft: game.spotsLeft,
    players: game.playerCount,
    distance: game.distanceKm != null ? `${formatDistance(game.distanceKm, units)} away` : undefined,
    description: game.description ? String(game.description).slice(0, 300) : undefined,
  };
  // Leave out empty fields so the request stays small.
  return Object.fromEntries(Object.entries(result).filter(([, value]) => value !== undefined));
}

// ---------------------------------------------------------------------------
// Keyword matching: what the panel shows when the AI is off or doesn't answer,
// so the feature still works (just less cleverly) without an API key.
// ---------------------------------------------------------------------------

const SPORT_WORDS = {
  basketball: ["basketball", "hoops", "bball", "b-ball"],
  soccer: ["soccer", "futbol", "fútbol"],
  volleyball: ["volleyball", "volley"],
  tennis: ["tennis"],
  pickleball: ["pickleball", "pickle"],
  football: ["football", "flag"],
};
const TIME_WORDS = [
  ["tonight", "tonight"],
  ["today", "today"],
  ["tomorrow", "tomorrow"],
  ["weekend", "weekend"],
  ["saturday", "weekend"],
  ["sunday", "weekend"],
  ["week", "week"],
];
const SKILL_WORDS = {
  casual: ["casual", "chill", "beginner", "beginners", "easy", "fun", "relaxed"],
  competitive: ["competitive", "serious", "intense", "advanced", "competitively"],
};
const NEAR_WORDS = ["near", "nearby", "close", "closest", "walking"];
const TIME_LABELS = { tonight: "tonight", today: "today", tomorrow: "tomorrow", weekend: "this weekend", week: "this week" };

const wordsIn = (text) => String(text ?? "").toLowerCase().match(/[a-zà-ÿ-]+/g) ?? [];

/** Does the game start tomorrow (local time)? */
function isTomorrow(game, now) {
  const date = getEventDate(game);
  if (!date) return false;
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const after = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 2);
  return date >= tomorrow && date < after;
}

/** What a request asks for, as far as simple keywords can tell. */
export function readKeywords(query) {
  const words = wordsIn(query);
  const has = (list) => list.some((w) => words.includes(w));
  return {
    sports: Object.keys(SPORT_WORDS).filter((id) => has(SPORT_WORDS[id])),
    time: TIME_WORDS.find(([word]) => words.includes(word))?.[1] ?? null,
    skill: Object.keys(SKILL_WORDS).find((level) => has(SKILL_WORDS[level])) ?? null,
    near: has(NEAR_WORDS),
  };
}

/**
 * Pick up to `max` games for a request without AI: keep the games that match
 * the sport, time and skill words in it, nearest first when the request says
 * "near" and distances are known, otherwise soonest first.
 *
 * @returns {{ picks: { id: string, reason: string }[], note: string }}
 */
export function keywordPicks(query, games, { now = new Date(), max = 5, units = "mi" } = {}) {
  const want = readKeywords(query);
  const fits = games.filter((game) => {
    if (want.sports.length && !want.sports.includes(game.sportId)) return false;
    if (want.time === "tomorrow" && !isTomorrow(game, now)) return false;
    if (want.time && want.time !== "tomorrow" && !matchesTime(game, want.time, now)) return false;
    if (want.skill && (game.skillLevel ?? "casual") !== want.skill) return false;
    return true;
  });

  const byDistance = want.near && fits.some((game) => game.distanceKm != null);
  const sorted = [...fits].sort((a, b) =>
    byDistance
      ? (a.distanceKm ?? Infinity) - (b.distanceKm ?? Infinity)
      : (getEventDate(a)?.getTime() ?? 0) - (getEventDate(b)?.getTime() ?? 0),
  );

  const matched = [
    ...want.sports.map((id) => sportName(id).toLowerCase()),
    want.time ? TIME_LABELS[want.time] : null,
    want.skill,
  ].filter(Boolean);

  const picks = sorted.slice(0, max).map((game) => {
    const facts = [
      `${plural(game.spotsLeft ?? 0, "spot")} left`,
      byDistance && game.distanceKm != null ? `${formatDistance(game.distanceKm, units)} away` : null,
    ].filter(Boolean);
    const reason = matched.length
      ? `Matches ${matched.join(", ")}; ${facts.join(", ")}.`
      : `One of the soonest open games; ${facts.join(", ")}.`;
    return { id: game.id, reason };
  });

  const note = picks.length
    ? matched.length
      ? `${plural(fits.length, "game")} matched your words.`
      : "No sport, time or skill words found, so these are the soonest open games."
    : "No open games match those words. Try another sport or time.";
  return { picks, note };
}

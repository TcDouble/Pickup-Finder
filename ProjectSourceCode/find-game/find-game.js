// "Find me a game" panel on the home page: the AI assistant (Responsible
// GenAI extra credit). The player types what they want, in their own words.
// This script loads the upcoming games with open spots, sends them with the
// request to the server (POST /api/find-game, run by ../ai/find-game.js), and
// shows the games Claude picked, each with a one-line reason and a Join
// button. When the AI is off or doesn't answer, it falls back to simple
// keyword matching (find-game-helpers.js) and says so.

import { auth, db } from "../firebase/firebase-config.js";
import { doc, getDoc } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { SPORTS, distanceKm, friendlyEventError, listEvents } from "../firebase/events.js";
import { loadMySettings } from "../assets/my-settings.js";
import { joinButton } from "../assets/join-button.js";
import {
  dateBox,
  el,
  formatDayTime,
  formatDistance,
  gameName,
  onPanelOpen,
  plural,
  sportName,
} from "../assets/panel-helpers.js";
import { EXAMPLES, gameForAi, keywordPicks, nowText } from "./find-game-helpers.js";

const MAX_GAMES = 50; // games to look through, as in Recommended

const form = document.getElementById("ai-form");
const input = document.getElementById("ai-query");
const nearBox = document.getElementById("ai-near");
const submit = document.getElementById("ai-submit");
const examples = document.getElementById("ai-examples");
const message = document.getElementById("ai-message");
const summary = document.getElementById("ai-summary");
const list = document.getElementById("ai-list");
const credit = document.getElementById("ai-credit");

let mySports = []; // from the player's profile, so "a sport I play" works
let myLocation = null; // { lat, lng }, asked for only when the box is ticked
let searchId = 0;

auth.authStateReady().then(async () => {
  const user = auth.currentUser;
  if (!user) return;
  try {
    const profile = await getDoc(doc(db, "users", user.uid));
    mySports = (profile.data()?.sports ?? []).filter((id) => SPORTS.includes(id));
  } catch (err) {
    console.error("Cannot read profile sports:", err);
  }
});

onPanelOpen("assistant", () => {
  if (!list.childElementCount) input.focus();
});

for (const text of EXAMPLES) {
  examples.append(
    el("button", { type: "button", class: "chip", onclick: () => ((input.value = text), search()) }, text),
  );
}

form.addEventListener("submit", (event) => {
  event.preventDefault();
  search();
});

nearBox.addEventListener("change", async () => {
  if (nearBox.checked && !myLocation && !(await locate())) {
    nearBox.checked = false;
    showMessage("Couldn't get your location, so distances are left out.");
  }
});

function showMessage(text, ok = false) {
  message.textContent = text;
  message.classList.toggle("ok", ok);
}

function locate() {
  return new Promise((resolve) => {
    if (!navigator.geolocation) return resolve(false);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        myLocation = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        resolve(true);
      },
      () => resolve(false),
      { timeout: 10000, maximumAge: 5 * 60 * 1000 },
    );
  });
}

/** Upcoming games that still have room and that you haven't joined, with distances if asked for. */
async function loadGames() {
  const games = (await listEvents({ openOnly: true, max: MAX_GAMES })).filter((game) => !game.isGoing);
  if (nearBox.checked && myLocation) {
    for (const game of games) {
      if (game.location) game.distanceKm = distanceKm(myLocation, game.location);
    }
  }
  return games;
}

/**
 * Ask the server's AI assistant. Falls back to keyword matching when the AI
 * is off, busy, or doesn't answer, so the panel always shows something.
 */
async function askAssistant(query, games, units) {
  const body = {
    query,
    now: nowText(),
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    sports: mySports.map(sportName),
    games: games.map((game) => gameForAi(game, units)),
  };
  let why = "The AI assistant didn't answer";
  try {
    const res = await fetch("/api/find-game", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok) return { ...data, source: "ai" };
    if (res.status === 400) return { error: data.message ?? "Try asking another way." };
    if (data.error === "ai-off") why = "The AI assistant isn't set up on this server";
    else if (res.status === 429) why = "The AI assistant is busy";
  } catch (err) {
    console.error("Cannot reach the AI assistant:", err);
    why = "Couldn't reach the AI assistant";
  }
  return { ...keywordPicks(query, games, { units }), source: "keywords", why };
}

async function search() {
  const query = input.value.trim();
  if (!query) {
    showMessage("Type what kind of game you're looking for.");
    input.focus();
    return;
  }
  await auth.authStateReady();
  if (!auth.currentUser) return;

  const id = ++searchId;
  submit.disabled = true;
  submit.textContent = "Finding games…";
  showMessage("");
  summary.textContent = "";
  credit.textContent = "";
  list.replaceChildren(el("p", { class: "muted" }, "Looking through the open games…"));

  try {
    const [{ units }, games] = await Promise.all([loadMySettings(), loadGames()]);
    const result = await askAssistant(query, games, units);
    if (id !== searchId) return;
    if (result.error) {
      list.replaceChildren();
      showMessage(result.error);
      return;
    }
    showResult(result, games, units);
  } catch (err) {
    if (id !== searchId) return;
    console.error("Cannot find games:", err);
    list.replaceChildren();
    showMessage(friendlyEventError(err));
  } finally {
    if (id === searchId) {
      submit.disabled = false;
      submit.textContent = "Find games";
    }
  }
}

function showResult(result, games, units) {
  const byId = new Map(games.map((game) => [game.id, game]));
  const picks = (result.picks ?? []).filter((pick) => byId.has(pick.id));

  const ai = result.source === "ai";
  summary.textContent = ai ? result.note ?? "" : `${result.why}, so these are keyword matches. ${result.note}`;
  summary.classList.toggle("fallback", !ai);

  list.replaceChildren(
    ...(picks.length
      ? picks.map((pick) => gameCard(byId.get(pick.id), pick.reason, units))
      : [el("p", { class: "muted" }, "No games to show. Try another sport or day, or host a game yourself.")]),
  );

  credit.textContent = ai
    ? `Picked by Claude${result.model ? ` (${result.model})` : ""} from ${plural(games.length, "open game")}. AI can get things wrong, so check the details before you go.`
    : `Matched by keywords from ${plural(games.length, "open game")}, not by AI.`;

  // The form fills most of the panel, so bring the answer into view.
  (summary.textContent ? summary : list).scrollIntoView({ block: "start", behavior: "smooth" });
}

// "3 spots left · 2.1 mi away · Casual"
function detailsLine(game, units) {
  return [
    `${plural(game.spotsLeft, "spot")} left`,
    game.distanceKm != null ? `${formatDistance(game.distanceKm, units)} away` : null,
    game.skillLevel === "competitive" ? "Competitive" : "Casual",
  ]
    .filter(Boolean)
    .join(" · ");
}

function gameCard(game, reason, units) {
  const details = el("span", { class: "muted" }, detailsLine(game, units));
  return el(
    "div",
    { class: "game-card" },
    dateBox(game.startTime),
    el(
      "div",
      { class: "list-text" },
      el("strong", {}, gameName(game)),
      el("span", { class: "muted" }, `${formatDayTime(game.startTime)} · ${game.location?.name ?? ""}`),
      details,
      reason ? el("span", { class: "ai-reason" }, reason) : null,
    ),
    joinButton(game, {
      onJoined: (joined) => {
        details.textContent = detailsLine({ ...joined, distanceKm: game.distanceKm }, units);
      },
      showMessage,
    }),
  );
}

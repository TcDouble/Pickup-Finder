import { auth, db, storage } from "../firebase/firebase-config.js";
import { onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { watchEvents, listMyEvents, friendlyEventError, rsvpToEvent, cancelRsvp } from "../firebase/events.js";
import { getPlayerStats } from "../firebase/sportsmanship.js";
import { DEFAULT_PHOTO, SPORT_NAMES, friendlyError, hasProfile } from "./auth-helpers.js";
import { photoError } from "./validateRegistration.js";
import { MAX_BIO } from "./validateProfile.js";
import { countGamesHosted, deleteAccount, getProfile, saveProfile, sendPasswordReset } from "./profile.js";
import { changeEmail, changePassword, getSettings, saveSettings, setCityPrivacy } from "./settings.js";
import { DEFAULT_SETTINGS } from "./validateSettings.js";
import { getShowOnline, setShowOnline } from "../firebase/presence.js";
import { loadMySettings, settingsChanged } from "../assets/my-settings.js";
import { geocode } from "../assets/geocode.js";
import { activeFilterCount, filteredCountText, setupEventFilters } from "./filters.js";
import { gameCountText, gameDetails, groupIntoPins, notStartedYet, pinLook, pinPosition, pinTitle, pinRsvpState } from "./map-pins.js";
import { el } from "../assets/panel-helpers.js";

const $ = (id) => document.getElementById(id);

// You have to be logged in to use the app. The page stays hidden (see .auth-pending
// in home.html) until we know who's here:
//   - not logged in        -> login page
//   - profile not finished -> registration page, which switches to "Finish setup"
//   - otherwise            -> show the app
// replace() keeps this page out of history, so Back doesn't bounce you here again.
onAuthStateChanged(auth, async (user) => {
  if (!user) {
    window.location.replace("login.html");
    return;
  }

  try {
    if (!(await hasProfile(user.uid))) {
      window.location.replace("registration.html");
      return;
    }
  } catch (err) {
    // Preserve the existing behavior if the profile check fails.
    console.error("Cannot check profile:", err);
  }

  // Show the app before waiting for Google Maps.
  document.documentElement.classList.remove("auth-pending");
  openPanelFromLink();
  loadMySettings().then((mine) => applyStartSports(mine.startSports));

  const status = document.querySelector(".game-count");
  const locationButton = document.getElementById("track-location");

  status.textContent = "Loading map...";
  locationButton.disabled = true;

  try {
    await initializePickupMap();
  } catch (err) {
    console.error("Cannot initialize map:", err);

    status.textContent =
      err instanceof Error
        ? err.message
        : "Map is unavailable. Please refresh to retry.";

    locationButton.disabled = true;
  }
});

$("logout-btn").addEventListener("click", async () => {
  await signOut(auth);
  window.location.replace("login.html");
});

// Sidebar buttons open their panel over the map; clicking the open one again closes it.
// "+ Host a game" opens the create-game form, which ../create-game/create-game.js runs.
// Notifications, Recommended, and Rate players are run by the scripts in
// ../notifications/, ../recommended/, and ../rate-players/, Friends and
// Online now by the scripts in ../social/, and the "Find me a game" AI
// assistant by ../find-game/find-game.js.
const navButtons = document.querySelectorAll(".sidebar [data-panel]");
const panels = document.querySelectorAll(".panel");

function showPanel(name) {
  panels.forEach((panel) => { panel.hidden = panel.id !== `panel-${name}`; });
  navButtons.forEach((btn) => btn.setAttribute("aria-pressed", String(btn.dataset.panel === name)));
  if (name === "profile") loadProfile();
  if (name === "games") loadMyGames("joined");
}

// Other scripts open a panel with showPanel() in ../assets/panel-helpers.js,
// which sends this event. Its detail is { name, gameId }.
document.addEventListener("pickup:show-panel", (event) => showPanel(event.detail?.name ?? null));

// Links in notifications open a panel: home.html?panel=rate&game=<id>.
// My games can also open on a tab: home.html?panel=games&view=hosting.
// The link is then cleared from the address bar, so a reload doesn't reopen it.
function openPanelFromLink() {
  const params = new URLSearchParams(window.location.search);
  if (!params.has("panel")) return;
  const name = params.get("panel");
  document.dispatchEvent(new CustomEvent("pickup:show-panel", {
    detail: { name, gameId: params.get("game") },
  }));
  const view = params.get("view");
  if (name === "games" && ["joined", "hosting", "past"].includes(view)) loadMyGames(view);
  history.replaceState(null, "", window.location.pathname);
}

navButtons.forEach((btn) => {
  btn.addEventListener("click", () => {
    showPanel(btn.getAttribute("aria-pressed") === "true" ? null : btn.dataset.panel);
  });
});

document.querySelectorAll(".close-btn").forEach((btn) => {
  btn.addEventListener("click", () => showPanel(null));
});

// ---------------------------------------------------------------------------
// Profile panel
// ---------------------------------------------------------------------------

const profileForm = $("profile-form");
const deleteForm = $("delete-form");
let profile = null;

function showMessage(id, text, ok = false) {
  $(id).textContent = text;
  $(id).classList.toggle("ok", ok);
}

function showProfileView(which) {
  $("profile-view").hidden = which !== "view";
  profileForm.hidden = which !== "edit";
  $("settings-view").hidden = which !== "settings";
  deleteForm.hidden = which !== "delete";
}

async function loadProfile() {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  showProfileView("view");
  showMessage("profile-message", "");
  try {
    // Stats are extras: if one fails, still show the profile.
    const [loaded, stats, hosted] = await Promise.all([
      getProfile({ auth, db }, uid),
      getPlayerStats(uid).catch((err) => console.error(err)),
      countGamesHosted({ db }, uid).catch((err) => console.error(err)),
    ]);
    profile = loaded;
    renderProfile(stats, hosted);
  } catch (err) {
    console.error(err);
    showMessage("profile-message", "We couldn't load your profile. Please try again.");
  }
}

function renderProfile(stats, hosted) {
  $("profile-photo").src = profile?.photoURL || DEFAULT_PHOTO;
  $("profile-name").textContent = profile?.displayName || "Your profile";
  const since = profile?.createdAt
    ? `Member since ${profile.createdAt.toLocaleDateString(undefined, { month: "short", year: "numeric" })}`
    : "";
  $("profile-meta").textContent = [profile?.city, since].filter(Boolean).join(" · ");

  $("stat-played").textContent = stats?.gamesPlayed ?? "–";
  $("stat-hosted").textContent = hosted ?? "–";
  $("stat-score").textContent = stats?.score ?? "–";

  const sports = profile?.sports ?? [];
  const tags = sports.map((sport) => {
    const tag = document.createElement("span");
    tag.className = "tag";
    const level = profile.sportLevels[sport];
    const name = SPORT_NAMES[sport] ?? sport;
    tag.textContent = level ? `${name} · ${level[0].toUpperCase()}${level.slice(1)}` : name;
    return tag;
  });
  if (tags.length === 0) {
    const none = document.createElement("span");
    none.className = "muted";
    none.textContent = "No sports yet.";
    tags.push(none);
  }
  $("profile-sports").replaceChildren(...tags);

  $("profile-bio").textContent = profile?.bio || "No bio yet.";
  $("profile-bio").classList.toggle("muted", !profile?.bio);
}

// --- Edit profile ---

const photoInput = $("edit-photo");
const photoPreview = $("edit-photo-preview");
const photoRemove = $("edit-photo-remove");
const sportBoxes = profileForm.querySelectorAll('input[name="sports"]');
const levelFor = (sport) => profileForm.querySelector(`select[name="level-${sport}"]`);
let newPhoto = null;
let removePhoto = false;
let previewURL = null;

function showEditPhoto() {
  if (previewURL) URL.revokeObjectURL(previewURL);
  previewURL = newPhoto ? URL.createObjectURL(newPhoto) : null;
  photoPreview.src = previewURL ?? (removePhoto ? null : profile?.photoURL) ?? DEFAULT_PHOTO;
  photoRemove.hidden = !newPhoto && (removePhoto || !profile?.photoURL);
}

function updateBioCount() {
  $("edit-bio-count").textContent = `${$("edit-bio").value.length} / ${MAX_BIO}`;
}

$("edit-profile-btn").addEventListener("click", () => {
  newPhoto = null;
  removePhoto = false;
  photoInput.value = "";
  showEditPhoto();
  $("edit-name").value = profile?.displayName ?? "";
  $("edit-city").value = profile?.city ?? "";
  $("edit-bio").value = profile?.bio ?? "";
  updateBioCount();
  sportBoxes.forEach((box) => {
    box.checked = profile?.sports.includes(box.value) ?? false;
    levelFor(box.value).value = profile?.sportLevels[box.value] ?? "casual";
    levelFor(box.value).disabled = !box.checked;
  });
  showMessage("edit-message", "");
  showProfileView("edit");
});

$("cancel-edit-btn").addEventListener("click", () => showProfileView("view"));

sportBoxes.forEach((box) => {
  box.addEventListener("change", () => { levelFor(box.value).disabled = !box.checked; });
});

$("edit-bio").addEventListener("input", updateBioCount);

photoInput.addEventListener("change", () => {
  const file = photoInput.files[0] ?? null;
  const problem = photoError(file);
  showMessage("edit-message", problem ?? "");
  if (problem) photoInput.value = "";
  newPhoto = problem ? null : file;
  if (newPhoto) removePhoto = false;
  showEditPhoto();
});

photoRemove.addEventListener("click", () => {
  photoInput.value = "";
  newPhoto = null;
  removePhoto = Boolean(profile?.photoURL);
  showEditPhoto();
});

profileForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const sports = [...sportBoxes].filter((box) => box.checked).map((box) => box.value);
  const input = {
    photo: newPhoto,
    removePhoto,
    displayName: $("edit-name").value,
    city: $("edit-city").value,
    sports,
    sportLevels: Object.fromEntries(sports.map((sport) => [sport, levelFor(sport).value])),
    bio: $("edit-bio").value,
  };

  const saveBtn = $("save-profile-btn");
  saveBtn.disabled = true;
  saveBtn.textContent = "Saving…";
  try {
    await saveProfile({ auth, db, storage }, input);
    await loadProfile();
    showMessage("profile-message", "Profile saved.", true);
  } catch (err) {
    console.error(err);
    const text =
      err.code === "profile/invalid" ? err.message
      : err.code === "permission-denied" ? "We couldn't save your profile. Please try again."
      : friendlyError(err.code);
    showMessage("edit-message", text);
  } finally {
    saveBtn.disabled = false;
    saveBtn.textContent = "Save";
  }
});

// --- Reset password ---

$("reset-password-btn").addEventListener("click", async () => {
  const btn = $("reset-password-btn");
  btn.disabled = true;
  try {
    const email = await sendPasswordReset({ auth });
    showMessage("settings-message", `We sent a reset link to ${email}.`, true);
  } catch (err) {
    console.error(err);
    showMessage("settings-message", friendlyError(err.code));
  } finally {
    btn.disabled = false;
  }
});

// --- Delete account ---

$("delete-account-btn").addEventListener("click", () => {
  $("delete-password").value = "";
  showMessage("delete-message", "");
  showProfileView("delete");
});

$("cancel-delete-btn").addEventListener("click", () => showProfileView("settings"));

deleteForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const btn = $("confirm-delete-btn");
  btn.disabled = true;
  btn.textContent = "Deleting…";
  try {
    await deleteAccount({ auth, db, storage }, $("delete-password").value);
    window.location.href = "login.html";
  } catch (err) {
    console.error(err);
    const text =
      err.code === "profile/invalid" ? err.message
      : err.code === "auth/invalid-credential" || err.code === "auth/wrong-password" ? "Incorrect password."
      : /^(auth|storage)\//.test(err.code ?? "") ? friendlyError(err.code)
      : friendlyEventError(err);
    showMessage("delete-message", text);
    btn.disabled = false;
    btn.textContent = "Delete account";
  }
});

// --- Settings ---

const settingsForms = {
  email: $("email-form"),
  password: $("password-form"),
};
const startSportBoxes = document.querySelectorAll('input[name="start-sports"]');
let settings = null;

const authErrorText = (err) =>
  err.code === "settings/invalid" ? err.message
  : err.code === "auth/invalid-credential" || err.code === "auth/wrong-password" ? "Incorrect current password."
  : err.code === "auth/email-already-in-use" ? "That email already has an account."
  : friendlyError(err.code);

function isDarkTheme() {
  const theme = document.documentElement.dataset.theme;
  return theme === "dark" || (!theme && window.matchMedia("(prefers-color-scheme: dark)").matches);
}

function readAppearance() {
  try {
    return {
      theme: localStorage.getItem("pickup-theme") ?? "system",
      large: localStorage.getItem("pickup-text") === "large",
    };
  } catch {
    return { theme: "system", large: false };
  }
}

function applyAppearance({ theme, large }) {
  const root = document.documentElement;
  if (theme === "light" || theme === "dark") root.dataset.theme = theme;
  else delete root.dataset.theme;
  if (large) root.dataset.text = "large";
  else delete root.dataset.text;
  try {
    localStorage.setItem("pickup-theme", theme);
    localStorage.setItem("pickup-text", large ? "large" : "normal");
  } catch {
    // Storage blocked: the choice lasts until the page is reloaded.
  }
}

// Start the sidebar's sport chips on the sports picked in Settings (none = all).
// The pins follow, since the chips filter the map.
function applyStartSports(sports) {
  filters.setActivities(sports);
}

function showHomeArea(area) {
  $("home-status").textContent = area
    ? `The map opens on ${area.label}.`
    : "The map opens on Boulder.";
}

function fillSettings() {
  $("settings-email").textContent = auth.currentUser?.email ?? "";
  $("set-show-city").checked = settings.showCity;
  $("set-friend-requests").value = settings.friendRequests;
  $("home-area").value = settings.homeArea?.label ?? "";
  showHomeArea(settings.homeArea);
  document.querySelectorAll('input[name="units"]').forEach((box) => {
    box.checked = box.value === settings.units;
  });
  startSportBoxes.forEach((box) => {
    box.checked = settings.startSports.includes(box.value);
  });
  const { theme, large } = readAppearance();
  document.querySelectorAll('input[name="theme"]').forEach((box) => {
    box.checked = box.value === theme;
  });
  $("set-large-text").checked = large;
}

// Each part loads on its own, so one failure doesn't blank the whole screen.
async function openSettings() {
  showProfileView("settings");
  showMessage("settings-message", "");
  Object.values(settingsForms).forEach((form) => form.reset());
  const problems = [];

  try {
    settings = await getSettings({ db }, auth.currentUser.uid);
  } catch (err) {
    console.error("Cannot load settings:", err);
    settings = { ...DEFAULT_SETTINGS };
    problems.push(settingsErrorText(err));
  }
  fillSettings();

  const online = $("set-online");
  try {
    online.checked = await getShowOnline();
    online.disabled = false;
  } catch (err) {
    console.error("Cannot load online status:", err);
    online.disabled = true;
    problems.push("Couldn't load your online status.");
  }

  if (problems.length) showMessage("settings-message", problems.join(" "));
}

// Firestore's "permission-denied" here almost always means the live rules
// don't have the settings collection yet.
function settingsErrorText(err) {
  if (err.code === "settings/invalid") return err.message;
  if (err.code === "permission-denied") {
    return "Settings can't be saved yet: the database rules need updating. Please tell the team.";
  }
  return friendlyError(err.code);
}

// Save some settings and say so; on failure, put the screen back as it was.
async function saveAndShow(changes, done = "Saved.") {
  try {
    settings = await saveSettings({ auth, db }, changes);
    settingsChanged(settings);
    showMessage("settings-message", done, true);
  } catch (err) {
    console.error("Cannot save settings:", err);
    showMessage("settings-message", settingsErrorText(err));
    if (settings) fillSettings();
  }
}

$("settings-btn").addEventListener("click", openSettings);
$("settings-back").addEventListener("click", () => loadProfile());

// Account
settingsForms.email.addEventListener("submit", async (e) => {
  e.preventDefault();
  const btn = $("email-btn");
  btn.disabled = true;
  showMessage("email-message", "");
  try {
    const email = await changeEmail({ auth }, {
      current: $("email-current").value,
      newEmail: $("new-email").value,
    });
    settingsForms.email.reset();
    showMessage("email-message", `Check ${email} for a link to confirm the change.`, true);
  } catch (err) {
    console.error(err);
    showMessage("email-message", authErrorText(err));
  } finally {
    btn.disabled = false;
  }
});

settingsForms.password.addEventListener("submit", async (e) => {
  e.preventDefault();
  const btn = $("password-btn");
  btn.disabled = true;
  showMessage("password-message", "");
  try {
    await changePassword({ auth }, {
      current: $("password-current").value,
      next: $("password-new").value,
      confirm: $("password-confirm").value,
    });
    settingsForms.password.reset();
    showMessage("password-message", "Password changed.", true);
  } catch (err) {
    console.error(err);
    showMessage("password-message", authErrorText(err));
  } finally {
    btn.disabled = false;
  }
});

// Privacy
$("set-online").addEventListener("change", async (e) => {
  try {
    await setShowOnline(e.target.checked);
    // The Online now panel has the same switch ("Show me"); keep it in step.
    document.dispatchEvent(new CustomEvent("pickup:show-online", { detail: { show: e.target.checked } }));
    showMessage("settings-message", e.target.checked ? "Others can see when you're online." : "You're hidden from Online now.", true);
  } catch (err) {
    console.error(err);
    e.target.checked = !e.target.checked;
    showMessage("settings-message", settingsErrorText(err));
  }
});

$("set-show-city").addEventListener("change", async (e) => {
  try {
    settings = await setCityPrivacy({ auth, db }, e.target.checked);
    settingsChanged(settings);
    showMessage("settings-message", e.target.checked ? "Your city shows on your profile." : "Your city is private now.", true);
  } catch (err) {
    console.error(err);
    e.target.checked = !e.target.checked;
    showMessage("settings-message", settingsErrorText(err));
  }
});

$("set-friend-requests").addEventListener("change", (e) => saveAndShow({ friendRequests: e.target.value }));

// Map
async function saveHomeArea(area) {
  await saveAndShow({ homeArea: area }, area ? `The map will open on ${area.label}.` : "The map will open on Boulder.");
  showHomeArea(settings?.homeArea ?? null);
}

$("home-find").addEventListener("click", async () => {
  const label = $("home-area").value.trim();
  if (!label) return showMessage("settings-message", "Type a place first, like a city or a park.");
  $("home-status").textContent = "Looking it up…";
  try {
    const found = await geocode(label);
    if (!found) {
      showHomeArea(settings?.homeArea ?? null);
      return showMessage("settings-message", "Couldn't find that place. Try adding the city or state.");
    }
    await saveHomeArea({ label, ...found });
  } catch (err) {
    console.error(err);
    showHomeArea(settings?.homeArea ?? null);
    showMessage("settings-message", "The place lookup isn't working right now. Try again soon.");
  }
});

$("home-here").addEventListener("click", () => {
  if (!navigator.geolocation) return showMessage("settings-message", "This browser can't share your location.");
  $("home-status").textContent = "Finding you…";
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      $("home-area").value = "My location";
      saveHomeArea({ label: "My location", lat: pos.coords.latitude, lng: pos.coords.longitude });
    },
    () => {
      showHomeArea(settings?.homeArea ?? null);
      showMessage("settings-message", "Couldn't get your location. Check the browser's location permission.");
    },
    { timeout: 10000 },
  );
});

$("home-clear").addEventListener("click", () => {
  $("home-area").value = "";
  saveHomeArea(null);
});

document.querySelectorAll('input[name="units"]').forEach((box) => {
  box.addEventListener("change", () => saveAndShow({ units: box.value }));
});

startSportBoxes.forEach((box) => {
  box.addEventListener("change", async () => {
    const sports = [...startSportBoxes].filter((b) => b.checked).map((b) => b.value);
    await saveAndShow({ startSports: sports });
    applyStartSports(settings?.startSports ?? []);
  });
});

// Appearance (saved in this browser only)
document.querySelectorAll('input[name="theme"]').forEach((box) => {
  box.addEventListener("change", () => {
    applyAppearance({ ...readAppearance(), theme: box.value });
    showMessage("settings-message", "Theme changed. The map switches next time it loads.", true);
  });
});

$("set-large-text").addEventListener("change", (e) => {
  applyAppearance({ ...readAppearance(), large: e.target.checked });
  showMessage("settings-message", "Saved.", true);
});

// Notifications live in their own panel; open it on its Settings tab.
$("open-notification-settings").addEventListener("click", () => {
  showPanel("notifications");
  document.querySelector('#panel-notifications .tabs button[data-view="settings"]')?.click();
});

const BOULDER = { lat: 40.0076, lng: -105.2659 };

let map;
let infoWindow;
// The latest games from watchEvents, before the sidebar filters.
let loadedEvents = null;
// Game pins by pin.key from map-pins.js: { marker, pin, look }. Live updates
// change these in place, so an open popup stays open with the new numbers.
const pinMarkers = new Map();
// Keep pending/error state outside the popup DOM: Firestore can redraw it
// while a request is in flight, including when another player joins.
const pinRsvpRequests = new Map();
let openPinKey = null;
let userMarker = null;
let trackingId = null;
let mapInitPromise;
let unsubscribeEvents;

const trackButton = document.getElementById("track-location");

// The sidebar filters (filters.js). They narrow down the games already loaded,
// so a change redraws the pins right away without asking Firestore again.
const filters = setupEventFilters(() => showGames());

// Load Google Maps.
async function loadGoogleMaps() {
  if (window.google?.maps?.importLibrary) {
    return;
  }

  // Load the local configuration only when the map needs it.
  let config;

  try {
    config = await import("./maps-config.local.js");
  } catch {
    throw new Error("Map configuration is unavailable.");
  }

  const key = config.MAPS_API_KEY;

  if (
    typeof key !== "string" ||
    !key.trim() ||
    key.trim() === "YOUR_GOOGLE_MAPS_API_KEY"
  ) {
    throw new Error("Map API key has not been configured.");
  }

  await new Promise((resolve, reject) => {
    const script = document.createElement("script");
    let finished = false;

    const timer = setTimeout(() => {
      finish(new Error("Map loading timed out. Please refresh to retry."));
    }, 15000);

    function finish(error) {
      if (finished) return;
      finished = true;
      clearTimeout(timer);

      // Safely ignore a callback arriving after a timeout.
      window.pickupMapsLoaded = () => {};

      if (error) {
        script.remove();
        reject(error);
      } else {
        resolve();
      }
    }

    window.pickupMapsLoaded = () => finish();

    script.src =
      "https://maps.googleapis.com/maps/api/js" +
      `?key=${encodeURIComponent(key.trim())}` +
      "&loading=async&callback=pickupMapsLoaded";

    script.async = true;

    script.onerror = () => {
      finish(new Error("Map could not load. Check your connection."));
    };

    document.head.appendChild(script);
  });
}

// Called by your existing login check.
function initializePickupMap() {
  if (!mapInitPromise) {
    mapInitPromise = setupPickupMap();
  }
  return mapInitPromise;
}

async function setupPickupMap() {
  await loadGoogleMaps();

  const { Map, InfoWindow } = await google.maps.importLibrary("maps");
  await google.maps.importLibrary("marker");

  // The map opens on the home area from Settings, in the page's theme.
  const { homeArea } = await loadMySettings();
  map = new Map(document.getElementById("google-map"), {
    center: homeArea ? { lat: homeArea.lat, lng: homeArea.lng } : BOULDER,
    zoom: 13,
    mapId: "DEMO_MAP_ID",
    zoomControl: false,
    colorScheme: isDarkTheme() ? "DARK" : "LIGHT",
  });

  infoWindow = new InfoWindow();
  infoWindow.addListener("closeclick", () => {
    openPinKey = null;
  });
  document.querySelector(".game-count").textContent = "Loading games...";
  unsubscribeEvents = watchEvents(
    {},
    (events) => {
      loadedEvents = events;
      warnAboutUnmappable(events);
      showGames();
    },
    (error) => {
      console.error("Cannot load events:", error);
      document.querySelector(".game-count").textContent =
        "Unable to load games";
    },
  );

  // The live query only skips games that had started when the page loaded,
  // so redraw every minute to drop the ones that have started since.
  setInterval(showGames, 60 * 1000);

  const zoomButtons = document.querySelectorAll(".zoom button");
  zoomButtons[0].addEventListener("click", () => {
    map.setZoom(map.getZoom() + 1);
  });
  zoomButtons[1].addEventListener("click", () => {
    map.setZoom(map.getZoom() - 1);
  });

  trackButton.disabled = false;
}

// Draw the loaded games, once the map and the first games are both here.
// Runs on every live change and every filter change.
function showGames() {
  if (!map || !loadedEvents) return;
  try {
    displayEvents(loadedEvents);
  } catch (err) {
    console.error("Cannot show games on the map:", err);
    document.querySelector(".game-count").textContent = "Unable to show games";
  }
}

// Games without a valid saved location can't go on the map.
function warnAboutUnmappable(events) {
  const skipped = events.filter((event) => !pinPosition(event));
  if (skipped.length > 0) {
    console.warn(
      "Games left off the map (no valid saved location):",
      skipped.map((event) => event?.id),
    );
  }
}

// Show the games from Firestore that match the sidebar filters as pins: one
// pin per spot (see map-pins.js), updated in place on every live change.
// Games without a valid saved location are left off the map, and one pin
// failing doesn't stop the rest.
function displayEvents(events) {
  const onMap = notStartedYet(events).filter((event) => pinPosition(event));
  const { pins } = groupIntoPins(filters.filterEvents(onMap));

  const shown = new Set();
  for (const pin of pins) {
    try {
      showPin(pin);
      shown.add(pin.key);
    } catch (err) {
      console.error(`Cannot show the pin at ${pin.key}:`, err);
    }
  }

  // Remove the pins for games that are gone (started, cancelled, moved) or
  // that the filters now hide.
  for (const [key, entry] of pinMarkers) {
    if (shown.has(key)) continue;
    entry.marker.map = null;
    pinMarkers.delete(key);
  }

  // Keep an open popup current, or close it if its pin is gone.
  if (openPinKey !== null) {
    const open = pinMarkers.get(openPinKey);
    if (open) {
      infoWindow.setContent(pinPopup(open.pin));
    } else {
      infoWindow.close();
      openPinKey = null;
    }
  }

  let gameCount = 0;
  for (const entry of pinMarkers.values()) gameCount += entry.pin.events.length;
  const filtering = activeFilterCount(filters.getFilters()) > 0;
  document.querySelector(".game-count").textContent = filtering
    ? filteredCountText(gameCount, onMap.length)
    : gameCountText(gameCount);
}

// Add a pin, or update the one already at that spot.
function showPin(pin) {
  const { icon, count } = pinLook(pin);
  const look = `${icon} ${count}`;
  const existing = pinMarkers.get(pin.key);
  if (existing) {
    existing.pin = pin;
    existing.marker.title = pinTitle(pin);
    if (existing.look !== look) {
      existing.marker.content = pinElement(icon, count);
      existing.look = look;
    }
    return;
  }

  const marker = new google.maps.marker.AdvancedMarkerElement({
    map,
    position: pin.position,
    title: pinTitle(pin),
    content: pinElement(icon, count),
  });
  // The listener reads the entry when clicked, so it always shows the latest games.
  marker.addListener("click", () => openPin(pin.key));
  pinMarkers.set(pin.key, { marker, pin, look });
}

function openPin(key) {
  const entry = pinMarkers.get(key);
  if (!entry) return;
  openPinKey = key;
  infoWindow.setContent(pinPopup(entry.pin));
  infoWindow.open({ map, anchor: entry.marker });
}

// The pin: the sport's icon, plus a count when several games share the spot.
function pinElement(icon, count) {
  return el(
    "div",
    { class: "map-pin" },
    el("span", { class: "map-pin-head", "aria-hidden": "true" }, icon),
    count > 1 && el("span", { class: "map-pin-count", "aria-hidden": "true" }, String(count)),
    el("span", { class: "map-pin-point", "aria-hidden": "true" }),
  );
}

// The popup for a pin. One game: its name, then where and when. Several
// games at one spot: the place, then each game soonest first.
function pinPopup(pin) {
  const games = pin.events.map((event) => gameDetails(event));
  const [first] = games;
  const where = [
    el("p", {}, first.place),
    first.address && el("p", { class: "muted" }, first.address),
  ];
  const whenAndWho = (game) => [
    el("p", {}, `${game.date} · ${game.time}`),
    el("p", { class: "muted" }, [game.players, game.skill].filter(Boolean).join(" · ")),
  ];

  if (games.length === 1) {
    return el("div", { class: "pin-popup" }, el("h3", {}, first.name), where, whenAndWho(first), pinRsvpControls(pin.events[0]));
  }
  return el(
    "div",
    { class: "pin-popup" },
    el("h3", {}, first.place),
    first.address && el("p", { class: "muted" }, first.address),
    el(
      "ul",
      {},
      games.map((game, index) =>
        el(
          "li",
          {},
          el("strong", {}, game.name),
          // Only when this game saved a different name for the same spot.
          game.place !== first.place && el("p", {}, game.place),
          whenAndWho(game),
          pinRsvpControls(pin.events[index]),
        ),
      ),
    ),
  );
}

function refreshOpenPin() {
  const open = pinMarkers.get(openPinKey);
  if (open) infoWindow.setContent(pinPopup(open.pin));
}

function pinRsvpControls(event) {
  const state = pinRsvpState(event, auth.currentUser?.uid);
  const request = pinRsvpRequests.get(event.id);
  const pending = request?.pending;
  const label = pending ? (request.action === "join" ? "Joining…" : "Leaving…") : state.label;
  const button = el("button", {
    type: "button",
    class: `btn${state.action === "join" ? " primary" : ""}`,
    "aria-label": `${label}: ${gameDetails(event).name}`,
    disabled: pending || !state.action,
    onclick: () => changePinRsvp(event, state.action),
  }, label);
  return el("div", { class: "pin-rsvp", "aria-busy": String(Boolean(pending)) },
    button,
    state.hint && el("p", { class: "hint" }, state.hint),
    request?.message && el("p", {
      class: `message${request.ok ? " ok" : ""}`,
      role: request.ok ? "status" : "alert",
    }, request.message));
}

async function changePinRsvp(event, action) {
  if (!action || pinRsvpRequests.get(event.id)?.pending) return;
  pinRsvpRequests.set(event.id, { pending: true, action });
  refreshOpenPin();
  try {
    await (action === "join" ? rsvpToEvent(event.id) : cancelRsvp(event.id));
    pinRsvpRequests.set(event.id, {
      pending: false, ok: true,
      message: action === "join" ? "You joined this event." : "You left this event.",
    });
    // watchEvents supplies the authoritative player count and membership.
    // If My games is also open, refresh its current tab as well.
    if (!$("panel-games").hidden) {
      const selected = document.querySelector('#panel-games .tabs button[aria-pressed="true"]');
      loadMyGames(selected?.textContent.trim().toLowerCase() ?? "joined");
    }
  } catch (err) {
    pinRsvpRequests.set(event.id, { pending: false, ok: false, message: friendlyEventError(err) });
  } finally {
    refreshOpenPin();
  }
}

function stopTracking() {
  if (trackingId !== null) {
    navigator.geolocation.clearWatch(trackingId);
    trackingId = null;
  }

  if (userMarker) {
    userMarker.map = null;
    userMarker = null;
  }

  trackButton.textContent = "Start location tracking";
}

// Start or stop tracking this browser's location.
trackButton.addEventListener("click", () => {
  if (!map) return;

  if (trackingId !== null) {
    stopTracking();
    return;
  }

  if (!navigator.geolocation) {
    alert("Geolocation is not supported.");
    return;
  }

  let firstUpdate = true;
  trackButton.textContent = "Stop location tracking";

  trackingId = navigator.geolocation.watchPosition(
    (position) => {
      const current = {
        lat: position.coords.latitude,
        lng: position.coords.longitude,
      };

      if (!userMarker) {
        userMarker = new google.maps.marker.AdvancedMarkerElement({
          map,
          position: current,
          title: "Your location",
          zIndex: 1000,
        });
      } else {
        userMarker.position = current;
      }

      if (firstUpdate) {
        map.panTo(current);
        map.setZoom(15);
        firstUpdate = false;
      }
    },
    (error) => {
      console.error("Location error:", error);
      stopTracking();
      alert("Unable to get your location. Check location permissions.");
    },
    {
      enableHighAccuracy: true,
      maximumAge: 5000,
      timeout: 15000,
    }
  );
});
// --- My games: load and display the user's games ---

const tabs = document.querySelectorAll("#panel-games .tabs button");
const myGamesList = $("my-games-list");
const myGamesMessage = $("my-games-message");
// Only the latest load may draw, so switching tabs quickly can't mix two lists.
let myGamesLoad = 0;

async function loadMyGames(view = "joined") {
  const loadId = ++myGamesLoad;
  // Opening the panel loads Joined, so highlight the tab being shown.
  tabs.forEach((t) =>
    t.setAttribute("aria-pressed", String(t.textContent.trim().toLowerCase() === view))
  );
  myGamesList.replaceChildren();
  myGamesMessage.textContent = "Loading games...";

  const role = view === "hosting" ? "hosting" : "joined";
  const when = view === "past" ? "past" : "upcoming";

  try {
    const events = await listMyEvents({ role, when });
    if (loadId !== myGamesLoad) return;

    myGamesMessage.textContent = "";

    if (events.length === 0) {
      myGamesList.textContent =
        view === "hosting"
          ? "You aren't hosting any upcoming games."
          : view === "past"
            ? "You don't have any past games."
            : "You haven't joined any upcoming games yet.";
      return;
    }

    events.forEach((event) => {
      const card = document.createElement("div");
      card.className = "game-card";

      const date = event.startTime instanceof Date
        ? event.startTime
        : new Date(event.startTime);

      const dateBox = document.createElement("div");
      dateBox.className = "date-box";

      const month = document.createElement("span");
      month.textContent = date.toLocaleDateString(undefined, {
        month: "short",
      });

      const day = document.createElement("span");
      day.textContent = date.getDate();

      dateBox.append(month, day);

      const details = document.createElement("div");
      details.className = "list-text";

      const sport = SPORT_NAMES[event.sportId] || "Pickup game";
      const heading = document.createElement("strong");
      heading.textContent = event.title
        ? `${sport} · ${event.title}`
        : `Pickup ${sport}`;

      const location = document.createElement("span");
      location.textContent = event.location?.name || "Location not listed";

      const time = document.createElement("span");
      time.textContent = date.toLocaleTimeString([], {
        hour: "numeric",
        minute: "2-digit",
      });

      const players = document.createElement("span");
      players.textContent =
        `${event.playerCount ?? 0} / ${event.playerLimit} players`;

      details.append(heading, location, time, players);
      card.append(dateBox, details);

      // Cancelled games stay in the list so players see what happened, but
      // they can't be edited anymore.
      if (event.status === "cancelled") {
        card.classList.add("dashed");
        const state = document.createElement("span");
        state.className = "card-state";
        state.textContent = "Cancelled";
        card.append(state);
      } else if (view === "hosting" && event.isHost) {
        const editButton = document.createElement("button");
        editButton.type = "button";
        editButton.className = "btn";
        editButton.textContent = "Edit";
        editButton.addEventListener("click", () => {
          window.location.href =
            `../edit-game/edit-game.html?game=${encodeURIComponent(event.id)}`;
        });
        card.append(editButton);
      }

      // Joined also lists the games you host (hosts count as players). The
      // host can't leave, only cancel, so those get a label instead.
      if (view === "joined" && event.isHost && event.status !== "cancelled") {
        const state = document.createElement("span");
        state.className = "card-state";
        state.textContent = "Hosting";
        card.append(state);
      } else if (view === "joined" && event.status !== "cancelled") {
        const leaveButton = document.createElement("button");
        leaveButton.type = "button";
        leaveButton.className = "btn";
        leaveButton.textContent = "Leave";
        leaveButton.addEventListener("click", async () => {
          if (!window.confirm("Are you sure you want to leave this game?")) {
            return;
          }

          leaveButton.disabled = true;
          leaveButton.textContent = "Leaving...";

          try {
            await cancelRsvp(event.id);
            // An open map popup may still say "You joined this event."
            pinRsvpRequests.delete(event.id);
            refreshOpenPin();
            await loadMyGames("joined");
          } catch (error) {
            console.error("Unable to leave game:", error);
            alert(friendlyEventError(error));
            leaveButton.disabled = false;
            leaveButton.textContent = "Leave";
          }
        });
        card.append(leaveButton);
      }
      myGamesList.append(card);
    });
  } catch (error) {
    if (loadId !== myGamesLoad) return;
    console.error("Unable to load games:", error);
    myGamesMessage.textContent = friendlyEventError(error);
  }
}

tabs.forEach((tab) => {
  tab.addEventListener("click", () => {
    const view = tab.textContent.trim().toLowerCase();
    loadMyGames(view);
  });
});

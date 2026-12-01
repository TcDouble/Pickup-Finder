/*
 * filters.js
 *
 * Handles the filter controls in the sidebar of the PickupFinder home page
 * (GitHub issue #7). This file does NOT interact with Firebase, Google Maps,
 * or map markers, so the matching rules are unit tested on their own
 * (../test/filters.spec.js).
 *
 * home.js passes the games from Firestore into filterEvents() and shows the
 * ones that match as pins on the map. setupEventFilters() calls onChange
 * whenever a filter changes, so home.js can redraw the pins right away.
 *
 * A filter left on its default lets every game through: no activity picked
 * means every sport, plus "Any time", "Any level", and an empty location.
 */

import { plural } from "../assets/panel-helpers.js";

/** The filters when nothing is picked: every game matches. */
export const NO_FILTERS = Object.freeze({
  location: "",
  time: "any",
  skill: "any",
  activities: Object.freeze([]),
});

// ---------------------------------------------------------------------------
// Matching games (no page needed)
// ---------------------------------------------------------------------------

/** Convert an event's startTime into a JavaScript Date, or null. */
export function getEventDate(event) {
  const start = event?.startTime;
  if (!start) return null;

  // Supports regular JavaScript Date objects.
  if (start instanceof Date) {
    return Number.isNaN(start.getTime()) ? null : start;
  }

  // Supports Firestore Timestamp objects.
  if (typeof start.toDate === "function") {
    return start.toDate();
  }

  // Supports timestamp values stored as numbers or strings.
  const date = new Date(start);
  return Number.isNaN(date.getTime()) ? null : date;
}

/**
 * Saturday 12:00 AM to Monday 12:00 AM of this weekend: today's weekend on a
 * Saturday or Sunday, otherwise the coming one.
 */
export function weekendRange(now = new Date()) {
  const day = now.getDay(); // 0 = Sunday, 6 = Saturday
  // On a Sunday the weekend started yesterday. Any other day, count forward.
  const daysToSaturday = day === 0 ? -1 : 6 - day;
  const saturday = addDays(startOfDay(now), daysToSaturday);
  return { from: saturday, to: addDays(saturday, 2) };
}

/**
 * Does the game start in the picked time window? `time` is a value from the
 * Time menu: "any", "today", "tonight" (5 PM to midnight), "weekend", or
 * "week" (today and the 6 days after it).
 */
export function matchesTime(event, time, now = new Date()) {
  if (!time || time === "any") return true;

  const date = getEventDate(event);
  if (!date) return false;

  const today = startOfDay(now);
  const tomorrow = addDays(today, 1);

  switch (time) {
    case "today":
      return date >= today && date < tomorrow;
    case "tonight": {
      const evening = new Date(today.getFullYear(), today.getMonth(), today.getDate(), 17);
      return date >= evening && date < tomorrow;
    }
    case "weekend": {
      const { from, to } = weekendRange(now);
      return date >= from && date < to;
    }
    case "week":
      return date >= today && date < addDays(today, 7);
    default:
      // A time this file doesn't know about filters nothing out.
      return true;
  }
}

/** Does the game fit every filter? `filters` is what getFilters() returns. */
export function matchesFilters(event, filters = NO_FILTERS, now = new Date()) {
  const { location = "", time = "any", skill = "any", activities = [] } = filters;

  // Activity filter: any of the picked sports.
  if (
    activities.length > 0 &&
    !activities.includes(String(event?.sportId ?? "").toLowerCase())
  ) {
    return false;
  }

  // Skill-level filter.
  if (
    skill &&
    skill !== "any" &&
    String(event?.skillLevel ?? "").toLowerCase() !== skill
  ) {
    return false;
  }

  // Time filter.
  if (!matchesTime(event, time, now)) {
    return false;
  }

  // Location text search: the place's name or address.
  const search = normalize(location);
  if (search) {
    const place = event?.location ?? {};
    const searchable = normalize([place.name, place.address].filter(Boolean).join(" "));
    if (!searchable.includes(search)) {
      return false;
    }
  }

  return true;
}

/** The games that fit every filter, in the same order. */
export function filterEvents(events, filters = NO_FILTERS, now = new Date()) {
  return (events ?? []).filter((event) => matchesFilters(event, filters, now));
}

/** How many filters are set to something other than "everything". */
export function activeFilterCount(filters = NO_FILTERS) {
  return [
    normalize(filters.location) !== "",
    Boolean(filters.time) && filters.time !== "any",
    Boolean(filters.skill) && filters.skill !== "any",
    (filters.activities ?? []).length > 0,
  ].filter(Boolean).length;
}

/**
 * The box above the map while filters are on: "Showing 3 of 12 games".
 * `total` is every game that can go on the map, before filtering.
 */
export function filteredCountText(shown, total) {
  if (total === 0) return "No upcoming games yet";
  if (shown === 0) return "No games match your filters";
  return `Showing ${shown} of ${plural(total, "game")}`;
}

// ---------------------------------------------------------------------------
// The controls on the page
// ---------------------------------------------------------------------------

/**
 * Wire up the filter controls in the sidebar of home.html.
 *
 * @param {(filters: object) => void} [onChange]  called after every change
 * @returns {{ filterEvents: (events: object[]) => object[], getFilters: () => object,
 *   setActivities: (sports: string[]) => void, clearFilters: () => void }}
 */
export function setupEventFilters(onChange = () => {}) {
  // Get references to the existing filter controls.
  const locationInput = document.getElementById("f-loc");
  const timeSelect = document.getElementById("f-time");
  const skillSelect = document.getElementById("f-skill");
  const activityChips = document.querySelectorAll(".filters .chip");
  const clearButton = document.getElementById("clear-filters");

  // Read the currently selected filter settings.
  function getFilters() {
    const activities = [];

    activityChips.forEach((chip) => {
      if (chip.getAttribute("aria-pressed") === "true") {
        activities.push(chip.dataset.sport || chip.textContent.trim().toLowerCase());
      }
    });

    return {
      location: normalize(locationInput.value),
      time: timeSelect.value || "any",
      skill: skillSelect.value || "any",
      activities,
    };
  }

  // Mark the controls that are set (chips already show it with aria-pressed),
  // and offer "Clear filters" while any filter is on.
  function showActiveFilters(filters) {
    locationInput.classList.toggle("is-set", filters.location !== "");
    timeSelect.classList.toggle("is-set", filters.time !== "any");
    skillSelect.classList.toggle("is-set", filters.skill !== "any");

    if (clearButton) {
      const count = activeFilterCount(filters);
      clearButton.hidden = count === 0;
      clearButton.textContent = count > 1 ? `Clear ${count} filters` : "Clear filter";
    }
  }

  // Notify home.js whenever a filter changes.
  function notifyChange() {
    const filters = getFilters();
    showActiveFilters(filters);
    onChange(filters);
  }

  // Pick exactly these sports, e.g. the start sports from Settings.
  function setActivities(sports = []) {
    activityChips.forEach((chip) => {
      const sport = chip.dataset.sport || chip.textContent.trim().toLowerCase();
      chip.setAttribute("aria-pressed", String(sports.includes(sport)));
    });
    notifyChange();
  }

  // Put every filter back to "everything".
  function clearFilters() {
    locationInput.value = "";
    timeSelect.value = "any";
    skillSelect.value = "any";
    activityChips.forEach((chip) => chip.setAttribute("aria-pressed", "false"));
    notifyChange();
  }

  // Activity chips can have multiple selections.
  activityChips.forEach((chip) => {
    chip.addEventListener("click", () => {
      const currentlySelected = chip.getAttribute("aria-pressed") === "true";
      chip.setAttribute("aria-pressed", String(!currentlySelected));
      notifyChange();
    });
  });

  // Location updates as the user types.
  locationInput.addEventListener("input", notifyChange);

  // Dropdown filters update when their selection changes.
  timeSelect.addEventListener("change", notifyChange);
  skillSelect.addEventListener("change", notifyChange);

  clearButton?.addEventListener("click", () => {
    // The button hides once nothing is set. With the keyboard, carry on from
    // the first filter instead of losing your place.
    const fromKeyboard = clearButton.matches(":focus-visible");
    clearFilters();
    if (fromKeyboard) locationInput.focus();
  });

  // The browser may have kept what was typed or picked before a reload.
  showActiveFilters(getFilters());

  // Give home.js access to the filtering function and current settings.
  return {
    filterEvents: (events) => filterEvents(events, getFilters()),
    getFilters,
    setActivities,
    clearFilters,
  };
}

// ---------------------------------------------------------------------------
// Internals
// ---------------------------------------------------------------------------

function startOfDay(date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

// Midnight, `days` calendar days after the day of `date`. Counting calendar
// days (not 24-hour blocks) keeps daylight saving changes from shifting it.
function addDays(date, days) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
}

// Lowercase, with runs of spaces squeezed to one, for the location search.
function normalize(text) {
  return String(text ?? "").trim().replace(/\s+/g, " ").toLowerCase();
}

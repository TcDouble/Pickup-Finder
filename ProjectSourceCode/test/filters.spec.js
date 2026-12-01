// Unit tests for the sidebar filters on the home page (issue #7). No browser,
// Google Maps, emulator, or database is involved: these are the functions in
// filters.js that decide which games match, plus a check of the filter
// controls' starting state in home.html.
import { readFileSync } from "node:fs";
import { expect } from "chai";
import {
  NO_FILTERS,
  activeFilterCount,
  filterEvents,
  filteredCountText,
  getEventDate,
  matchesFilters,
  matchesTime,
  weekendRange,
} from "../login-and-registration/filters.js";
import { SPORT_NAMES } from "../assets/panel-helpers.js";

// Dates are built from local parts (year, month - 1, day, hour), so the tests
// pass in any time zone. November 2026: Sat 21, Sun 22, Mon 23, Wed 25.
const at = (day, hour = 12, minute = 0) => new Date(2026, 10, day, hour, minute);

// A game as watchEvents hands it to home.js (after toEvent in events.js).
function game(id, fields = {}) {
  return {
    id,
    sportId: "basketball",
    title: "5v5",
    skillLevel: "casual",
    startTime: at(25, 18),
    location: { name: "North Boulder Park", address: "3195 4th St, Boulder, CO", lat: 40.0335, lng: -105.2815 },
    playerLimit: 10,
    ...fields,
  };
}

const filters = (changes) => ({ ...NO_FILTERS, ...changes });
const ids = (events) => events.map((event) => event.id);

describe("sidebar filters (unit)", () => {
  describe("with nothing picked", () => {
    it("shows every game, whatever its sport, level, time, or place", () => {
      const games = [
        game("basketball"),
        game("tennis", { sportId: "tennis", skillLevel: "competitive" }),
        game("football", { sportId: "football", startTime: at(30, 9) }),
        game("no-start", { startTime: null }),
        game("no-place", { location: null }),
      ];
      expect(ids(filterEvents(games, NO_FILTERS, at(22, 10)))).to.deep.equal(ids(games));
      expect(ids(filterEvents(games))).to.deep.equal(ids(games));
    });

    it("starts that way on the page: no sport picked, Any time, Any level, empty location", () => {
      const html = readFileSync(new URL("../login-and-registration/home.html", import.meta.url), "utf8");
      const form = html.match(/<form class="filters"[\s\S]*?<\/form>/)?.[0];
      expect(form, "the filters form in home.html").to.be.a("string");

      const chips = [...form.matchAll(/<button[^>]*class="chip"[^>]*>/g)].map(([tag]) => tag);
      expect(chips.map((tag) => tag.match(/data-sport="(\w+)"/)?.[1])).to.deep.equal(Object.keys(SPORT_NAMES));
      for (const tag of chips) expect(tag).to.contain('aria-pressed="false"');

      const firstOption = (id) => form.match(new RegExp(`<select id="${id}">\\s*<option value="([^"]*)"`))?.[1];
      expect(firstOption("f-time")).to.equal(NO_FILTERS.time);
      expect(firstOption("f-skill")).to.equal(NO_FILTERS.skill);
      expect(form).not.to.match(/<option[^>]*selected/);
      expect(form.match(/<input id="f-loc"[^>]*>/)?.[0]).not.to.contain("value=");
    });
  });

  describe("Activity", () => {
    const games = [
      game("basketball"),
      game("soccer", { sportId: "soccer" }),
      game("tennis", { sportId: "tennis" }),
      game("football", { sportId: "football" }),
    ];

    it("shows only the picked sport", () => {
      expect(ids(filterEvents(games, filters({ activities: ["tennis"] })))).to.deep.equal(["tennis"]);
    });

    it("shows any of several picked sports, in the original order", () => {
      expect(ids(filterEvents(games, filters({ activities: ["football", "basketball"] })))).to.deep.equal([
        "basketball",
        "football",
      ]);
    });

    it("leaves out a game with no sport once a sport is picked", () => {
      expect(matchesFilters(game("x", { sportId: undefined }), filters({ activities: ["basketball"] }))).to.equal(false);
    });
  });

  describe("Skill level", () => {
    it("shows only games at the picked level", () => {
      const games = [game("casual"), game("competitive", { skillLevel: "competitive" })];
      expect(ids(filterEvents(games, filters({ skill: "competitive" })))).to.deep.equal(["competitive"]);
      expect(ids(filterEvents(games, filters({ skill: "casual" })))).to.deep.equal(["casual"]);
    });
  });

  describe("Location", () => {
    const games = [
      game("nbp"),
      game("valmont", { location: { name: "Valmont City Park", address: "5275 Valmont Rd", lat: 40.03, lng: -105.23 } }),
      game("no-address", { location: { name: "CU Tennis Courts", lat: 40.0, lng: -105.26 } }),
      game("no-location", { location: null }),
    ];

    it("matches part of the place's name or address, ignoring case and extra spaces", () => {
      expect(ids(filterEvents(games, filters({ location: "valmont" })))).to.deep.equal(["valmont"]);
      expect(ids(filterEvents(games, filters({ location: "  4TH   st " })))).to.deep.equal(["nbp"]);
      expect(ids(filterEvents(games, filters({ location: "tennis" })))).to.deep.equal(["no-address"]);
      expect(ids(filterEvents(games, filters({ location: "park" })))).to.deep.equal(["nbp", "valmont"]);
    });

    it("finds nothing when no place matches", () => {
      expect(filterEvents(games, filters({ location: "denver" }))).to.deep.equal([]);
    });
  });

  describe("Time", () => {
    // Wednesday, November 25, 2026, 10:00 AM
    const wednesday = at(25, 10);

    it("Any time lets every game through, even one without a start time", () => {
      expect(matchesTime(game("x", { startTime: null }), "any", wednesday)).to.equal(true);
    });

    it("Today: games later today, not tomorrow", () => {
      expect(matchesTime(game("x", { startTime: at(25, 18) }), "today", wednesday)).to.equal(true);
      expect(matchesTime(game("x", { startTime: at(25, 23, 59) }), "today", wednesday)).to.equal(true);
      expect(matchesTime(game("x", { startTime: at(26, 0) }), "today", wednesday)).to.equal(false);
      expect(matchesTime(game("x", { startTime: at(24, 18) }), "today", wednesday)).to.equal(false);
    });

    it("Tonight: today from 5 PM to midnight", () => {
      expect(matchesTime(game("x", { startTime: at(25, 16, 59) }), "tonight", wednesday)).to.equal(false);
      expect(matchesTime(game("x", { startTime: at(25, 17) }), "tonight", wednesday)).to.equal(true);
      expect(matchesTime(game("x", { startTime: at(25, 23, 30) }), "tonight", wednesday)).to.equal(true);
      expect(matchesTime(game("x", { startTime: at(26, 18) }), "tonight", wednesday)).to.equal(false);
    });

    it("This weekend, on a weekday: the coming Saturday and Sunday", () => {
      expect(matchesTime(game("x", { startTime: at(27, 20) }), "weekend", wednesday)).to.equal(false); // Friday
      expect(matchesTime(game("x", { startTime: at(28, 0) }), "weekend", wednesday)).to.equal(true); // Saturday
      expect(matchesTime(game("x", { startTime: at(29, 23) }), "weekend", wednesday)).to.equal(true); // Sunday
      expect(matchesTime(game("x", { startTime: at(30, 0) }), "weekend", wednesday)).to.equal(false); // Monday
    });

    it("This weekend, on a Sunday: the rest of today, not next weekend", () => {
      const sunday = at(22, 10);
      expect(matchesTime(game("x", { startTime: at(22, 15) }), "weekend", sunday)).to.equal(true);
      expect(matchesTime(game("x", { startTime: at(23, 9) }), "weekend", sunday)).to.equal(false); // Monday
      expect(matchesTime(game("x", { startTime: at(28, 10) }), "weekend", sunday)).to.equal(false); // next Saturday
    });

    it("This weekend, on a Saturday: today and tomorrow", () => {
      const saturday = at(21, 9);
      expect(matchesTime(game("x", { startTime: at(21, 18) }), "weekend", saturday)).to.equal(true);
      expect(matchesTime(game("x", { startTime: at(22, 18) }), "weekend", saturday)).to.equal(true);
      expect(matchesTime(game("x", { startTime: at(28, 18) }), "weekend", saturday)).to.equal(false);
    });

    it("Next 7 days: today and the 6 days after it", () => {
      expect(matchesTime(game("x", { startTime: at(25, 18) }), "week", wednesday)).to.equal(true);
      expect(matchesTime(game("x", { startTime: new Date(2026, 11, 1, 23) }), "week", wednesday)).to.equal(true); // Tue Dec 1
      expect(matchesTime(game("x", { startTime: new Date(2026, 11, 2, 0) }), "week", wednesday)).to.equal(false); // Wed Dec 2
    });

    it("leaves out a game with no start time once a time is picked", () => {
      for (const time of ["today", "tonight", "weekend", "week"]) {
        expect(matchesTime(game("x", { startTime: null }), time, wednesday), time).to.equal(false);
        expect(matchesTime(game("x", { startTime: "not a date" }), time, wednesday), time).to.equal(false);
      }
    });

    it("lets every game through for a time it doesn't know", () => {
      expect(matchesTime(game("x"), "someday", wednesday)).to.equal(true);
    });
  });

  describe("weekendRange", () => {
    it("runs from Saturday 12:00 AM to Monday 12:00 AM", () => {
      expect(weekendRange(at(25, 10))).to.deep.equal({ from: at(28, 0), to: at(30, 0) }); // Wednesday
      expect(weekendRange(at(27, 23, 59))).to.deep.equal({ from: at(28, 0), to: at(30, 0) }); // Friday night
      expect(weekendRange(at(21, 0))).to.deep.equal({ from: at(21, 0), to: at(23, 0) }); // Saturday
      expect(weekendRange(at(22, 23))).to.deep.equal({ from: at(21, 0), to: at(23, 0) }); // Sunday
    });
  });

  describe("getEventDate", () => {
    it("reads a Date, a Firestore Timestamp, or a date string or number", () => {
      const when = at(25, 18);
      expect(getEventDate({ startTime: when })).to.equal(when);
      expect(getEventDate({ startTime: { toDate: () => when } })).to.deep.equal(when);
      expect(getEventDate({ startTime: when.toISOString() })).to.deep.equal(when);
      expect(getEventDate({ startTime: when.getTime() })).to.deep.equal(when);
    });

    it("returns null for a missing or broken start time", () => {
      for (const event of [{}, { startTime: null }, { startTime: "soon" }, { startTime: new Date(NaN) }, null]) {
        expect(getEventDate(event)).to.equal(null);
      }
    });
  });

  describe("all filters together", () => {
    it("shows only games that fit every filter", () => {
      const now = at(25, 10);
      const games = [
        game("fits", { sportId: "soccer", skillLevel: "competitive", startTime: at(25, 19) }),
        game("wrong-sport", { skillLevel: "competitive", startTime: at(25, 19) }),
        game("wrong-level", { sportId: "soccer", startTime: at(25, 19) }),
        game("wrong-time", { sportId: "soccer", skillLevel: "competitive", startTime: at(25, 12) }),
        game("wrong-place", {
          sportId: "soccer",
          skillLevel: "competitive",
          startTime: at(25, 19),
          location: { name: "Valmont City Park", lat: 40.03, lng: -105.23 },
        }),
      ];
      const picked = { location: "north boulder", time: "tonight", skill: "competitive", activities: ["soccer"] };
      expect(ids(filterEvents(games, picked, now))).to.deep.equal(["fits"]);
    });
  });

  describe("activeFilterCount", () => {
    it("counts each filter that isn't set to everything", () => {
      expect(activeFilterCount(NO_FILTERS)).to.equal(0);
      expect(activeFilterCount(filters({ location: "   " }))).to.equal(0);
      expect(activeFilterCount(filters({ activities: ["soccer", "tennis"] }))).to.equal(1);
      expect(activeFilterCount({ location: "park", time: "today", skill: "casual", activities: ["soccer"] })).to.equal(4);
    });
  });

  describe("filteredCountText", () => {
    it("says how many games match out of all of them", () => {
      expect(filteredCountText(3, 12)).to.equal("Showing 3 of 12 games");
      expect(filteredCountText(1, 1)).to.equal("Showing 1 of 1 game");
    });

    it("says when nothing matches, or when there are no games at all", () => {
      expect(filteredCountText(0, 12)).to.equal("No games match your filters");
      expect(filteredCountText(0, 0)).to.equal("No upcoming games yet");
    });
  });
});

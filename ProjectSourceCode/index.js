// Pickup-Finder web server (Lab 12).
//
// Serves the pages in this folder so the site can run on Render. The pages
// still talk to Firebase straight from the browser; this server only hands out
// the files, plus the Google Maps key, which it reads from MAPS_API_KEY so the
// key never has to be committed. It also runs the "Find me a game" AI
// assistant (POST /api/find-game, see ai/find-game.js), which needs
// ANTHROPIC_API_KEY.
//
// Run it locally from ProjectSourceCode/:
//   npm install
//   MAPS_API_KEY=<your key> npm start      # then open http://localhost:3000
// or put MAPS_API_KEY and ANTHROPIC_API_KEY in ProjectSourceCode/.env (see
// .env.example), which `npm start` reads.
//
// On Render: root directory ProjectSourceCode, build command `npm install`,
// start command `node index.js`, and MAPS_API_KEY and ANTHROPIC_API_KEY under
// Environment. Render sets PORT itself. /welcome works as the health check path.

import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import { FindGameError, cleanRequest, makeClaudeFinder, rateLimiter } from "./ai/find-game.js";

const ROOT = path.dirname(fileURLToPath(import.meta.url));

// Folders the browser loads files from. Everything else in ProjectSourceCode
// (the notifier and its keys, tests, node_modules, package files) is never served.
const PUBLIC_DIRS = [
  "assets",
  "create-game",
  "edit-game",
  "find-game",
  "firebase",
  "login-and-registration",
  "notifications",
  "rate-players",
  "recommended",
  "social",
];

// home.js imports the Maps key from this file. Developers can still keep a
// real maps-config.local.js here (see login-and-registration/MAPS_SETUP.md).
const MAPS_CONFIG_PATH = "/login-and-registration/maps-config.local.js";
const LOCAL_MAPS_CONFIG = path.join(ROOT, MAPS_CONFIG_PATH);

/**
 * Build the app without starting it, so the tests can call it directly.
 *
 * @param {object} [options]
 * @param {string} [options.mapsApiKey]  defaults to the MAPS_API_KEY environment variable
 * @param {Function|null} [options.findGame]  answers "Find me a game" requests;
 *        defaults to Claude when ANTHROPIC_API_KEY is set, otherwise null (off)
 */
export function createApp({ mapsApiKey = process.env.MAPS_API_KEY, findGame = makeClaudeFinder() } = {}) {
  const app = express();
  app.disable("x-powered-by");
  // Render puts a proxy in front of the app; this makes req.ip the visitor's address.
  app.set("trust proxy", 1);

  // The home page sends visitors who aren't logged in to the login page.
  app.get("/", (req, res) => res.redirect("/login-and-registration/home.html"));

  // Lab 10's test route, and a cheap health check for Render.
  app.get("/welcome", (req, res) => res.json({ status: "success", message: "Welcome!" }));

  app.get(MAPS_CONFIG_PATH, (req, res) => {
    res.type("text/javascript").set("Cache-Control", "no-store");
    const key = mapsApiKey?.trim();
    if (key) {
      res.send(`export const MAPS_API_KEY = ${JSON.stringify(key)};\n`);
    } else if (existsSync(LOCAL_MAPS_CONFIG)) {
      res.sendFile(LOCAL_MAPS_CONFIG);
    } else {
      // Without a key the map can't load, but the rest of the home page still works.
      res.send(
        'console.warn("No Google Maps key: set MAPS_API_KEY where the server runs.");\n' +
          'export const MAPS_API_KEY = "";\n',
      );
    }
  });

  // "Find me a game": the page sends the player's request and the open games,
  // Claude picks the best matches. 503 tells the page the AI is off, so it
  // falls back to keyword matching.
  const perVisitor = rateLimiter({ limit: 10, windowMs: 60_000 });
  const perHour = rateLimiter({ limit: 300, windowMs: 60 * 60_000 });
  app.post("/api/find-game", express.json({ limit: "200kb" }), async (req, res) => {
    if (!findGame) {
      return res.status(503).json({ error: "ai-off", message: "The AI assistant isn't set up on this server." });
    }
    if (!perVisitor(req.ip) || !perHour("everyone")) {
      return res.status(429).json({ error: "busy", message: "Too many requests. Wait a minute and try again." });
    }
    let request;
    try {
      request = cleanRequest(req.body);
    } catch (err) {
      return res.status(err.status ?? 400).json({ error: "bad-request", message: err.message });
    }
    if (!request.games.length) {
      return res.json({ picks: [], note: "There are no upcoming games with open spots right now.", source: "ai" });
    }
    try {
      const result = await findGame(request);
      res.json({ ...result, source: "ai" });
    } catch (err) {
      console.error("Find me a game failed:", err?.name, err?.status ?? "", err?.message);
      const message = err instanceof FindGameError ? err.message : "The AI assistant didn't answer.";
      res.status(502).json({ error: "ai-failed", message });
    }
  });

  // Never serve installed packages or tests, even inside a public folder.
  app.use((req, res, next) => {
    if (/\/(node_modules|tests?)(\/|$)/.test(req.path)) return res.status(404).send("Not found");
    next();
  });

  for (const dir of PUBLIC_DIRS) {
    app.use(`/${dir}`, express.static(path.join(ROOT, dir)));
  }

  app.use((req, res) => res.status(404).send("Not found"));
  return app;
}

// Start listening only when run as `node index.js`, not when a test imports it.
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT) || 3000;
  createApp().listen(port, () => {
    console.log(`Pickup-Finder is running at http://localhost:${port}`);
    if (!process.env.MAPS_API_KEY?.trim() && !existsSync(LOCAL_MAPS_CONFIG)) {
      console.warn("MAPS_API_KEY isn't set, so the home page map won't load.");
    }
    const finder = makeClaudeFinder();
    if (finder) console.log(`Find me a game uses ${finder.model}.`);
    else console.warn("ANTHROPIC_API_KEY isn't set, so Find me a game uses simple keyword matching instead of AI.");
  });
}

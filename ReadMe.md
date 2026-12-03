## Link to Project Doc
https://docs.google.com/document/d/1VCmEpDmPPw9EBAju5EfOgMI8p5ca2OstQjfF0AUy2X0/edit?usp=sharing

# Pickup-Finder

**CSCI 3308 — Team 012-4**

## Project Overview

Pickup-Finder is a web application designed to help students and local sports enthusiasts find, create, and join pickup sports games.

The goal is to make it easier for users to connect with other players and organize recreational sporting events. Players sign up, see upcoming games as pins on a map, host their own games, and join games recommended for them. After a game, players rate each other's sportsmanship, and the app uses those ratings to match good sports with each other. Players can also choose to get match alerts, game reminders, and rating requests by email, text message, or desktop notification.

## Contributors

| Name | GitHub |
| --- | --- |
| Greyson | [gtots1656](https://github.com/gtots1656) |
| Julian Rayon | [julianrayon-collab](https://github.com/julianrayon-collab) |
| Jun Hong | [j01001000](https://github.com/j01001000) |
| Paul Afriyie | [miner5758](https://github.com/miner5758) |
| Thiru | [TcDouble](https://github.com/TcDouble) |
| Zhuchen Peng | [KUHN114514](https://github.com/KUHN114514) |

## Deployed Application

The app is live on Render: **https://pickup-finder.onrender.com/**

Render runs the web server in `ProjectSourceCode/index.js`. Open the link to sign in or create an account.

## Features

- **User Registration and Login:** Secure user authentication using Firebase Authentication. The home page requires login: a signed-out user is sent to the login page, and a user with no profile is sent to registration.
- **User Profiles:** Store user information and preferences using Cloud Firestore, with optional profile picture uploads using Firebase Storage. The Profile panel on the home page shows your games played, games hosted, and sportsmanship score, and lets you edit your picture, name, city, sports and skill levels, and bio, get a password reset email, or delete your account.
- **Google Maps Integration:** An interactive map on the home page shows upcoming games as pins, loaded live from Firestore. Clicking a pin shows the sport, place, time, player count, and skill level, with a button to join or leave the game right there. "Start location tracking" shows your position on the map without saving it anywhere.
- **Filters:** The sidebar filters the map by sport, time (today, tonight, this weekend, or the next 7 days), skill level, and place name, and the map shows how many games match.
- **Create Games:** Allow authenticated users to create sports events with information such as location, date, time, sport, skill level, and player limit, from the "+ Host a game" panel on the home page.
- **My Games and Editing:** The My games panel lists the games you've joined (with a Leave button), the games you host, and your past games. Hosts can edit a game's details or cancel it.
- **Find me a game (AI assistant):** Type what you feel like playing in your own words, like "casual basketball near campus this weekend", and the assistant picks the best matching open games, each with a one-line reason and a Join button. It uses Claude, Anthropic's AI model, through our server. See [AI Feature: Find me a game](#ai-feature-find-me-a-game).
- **Recommended Games and Matchmaking:** The Recommended panel ranks open games by how close their players' sportsmanship scores are to yours, with a Join button on each game.
- **Sportsmanship Ratings:** After a game, the Rate players panel lets you rate each other player positive or negative, with an optional comment, within 14 days. Each player gets a public sportsmanship score from 0 to 100.
- **Notifications:** The Notifications panel shows an in-app inbox and notification settings. A Node.js notifier server, run in Docker, sends match alerts for new games, a reminder an hour before each game, and a request to rate the players after it, by email, text message, or desktop notification, whichever the player turns on.
- **Friends:** The Friends panel lets you send, accept, decline, and cancel friend requests, find players by name, unfriend, see which friends are online or when they were last on, and see the upcoming games your friends are going to, with a Join button.
- **Who's Online:** The Online now panel lists the players who have the app open right now, friends first, with an Add friend button, and the sidebar shows how many are online. A "Show me in this list" box lets you hide yourself.
- **Global Chat:** One chat room where every signed-in player can post, for finding teammates at the last minute.
- **Settings:** The Profile panel's Settings screen covers your account (change email or password, reset password, delete account), privacy (online status, hiding your city, who can send friend requests), the map (home area, miles or kilometers, starting sports), and appearance (light, dark, or system theme, and larger text).
- **Event Database:** Store game information and participant data in Firebase Firestore. Firestore security rules decide who can read and change each collection, and enforce the player limit and host-only edits. The rules and indexes are deployed to the live Firebase project.
- **User Interface:** Responsive pages built with HTML, CSS, and JavaScript, sharing one global `style.css` in CU Boulder's colors, with a dark mode and layouts for phones.

### Future Enhancements

- Search for games and players from one search box (issue #34).
- Ads to support the app (issue #14).
- Releasing the iOS app, which already wraps the same pages with Capacitor, on the App Store.
- Moderation tools for the global chat.

## Technologies Used

- HTML, CSS, JavaScript (ES modules, no build step)
- Firebase Authentication
- Firebase Firestore, with security rules
- Firebase Storage
- Firebase Cloud Messaging (desktop notifications)
- Google Maps JavaScript API
- Node.js and Express, for the web server (`index.js`), the notifier server, and the tests
- Anthropic Claude API (`@anthropic-ai/sdk`), for the Find me a game AI assistant
- Nodemailer (email) and Twilio (text messages) in the notifier
- Docker and Docker Compose
- Mocha and Chai for automated testing
- Firebase Emulator Suite, so tests never touch live data

## Prerequisites

To run the app:

- A modern web browser.
- Node.js 20 or newer, to run the web server (`ProjectSourceCode/index.js`). Python 3 or any other static file server also works.
- Your own Google Maps JavaScript API key (see `ProjectSourceCode/login-and-registration/MAPS_SETUP.md`).
- An Anthropic API key, for the Find me a game AI assistant (from https://console.anthropic.com/settings/keys). Optional: without it, the assistant falls back to simple keyword matching.

To run the tests or the notifier:

- Node.js 20 or newer (the notifier needs 20.12 or newer).
- Java 21 or newer, for the Firebase emulators.
- Docker and Docker Compose, to run the tests or the notifier in containers instead.

## Project Structure

- `ProjectSourceCode/` — Main application source code
- `ProjectSourceCode/index.js` — Web server that serves the pages and the Google Maps key (what Render runs)
- `ProjectSourceCode/login-and-registration/` — Login, registration, and home pages, with the map
- `ProjectSourceCode/create-game/` — Game creation functionality
- `ProjectSourceCode/edit-game/` — The Edit game page for hosts
- `ProjectSourceCode/recommended/`, `rate-players/`, `notifications/`, `social/` — Home page panels for recommended games, sportsmanship ratings, notifications, friends, who's online, and the global chat
- `ProjectSourceCode/find-game/` — The Find me a game panel (the page side of the AI assistant)
- `ProjectSourceCode/ai/` — The server side of the AI assistant: the prompt and the call to Claude (never sent to browsers)
- `ProjectSourceCode/assets/` — Global `style.css`, shared panel helpers, and images
- `ProjectSourceCode/firebase/` — Firebase configuration and backend: events, sportsmanship, matchmaking, notifications, friends, who's online, security rules, and their tests
- `ProjectSourceCode/notifier/` — Notifier server that sends email, text, and desktop notifications (Node.js, Docker)
- `ProjectSourceCode/test/` — Automated tests
- `ProjectSourceCode/docker-compose.test.yaml` — Docker testing configuration
- `ProjectSourceCode/README.md` — Database design, collections, and risks
- `milestones/uat-plan.md` — User Acceptance Testing plan
- `MilestoneSubmissions/` — Project proposal, release notes (`ReleaseNotes.md`), the final presentation (`ProjectPresentation_012-4.pdf`), and the GenAI usage log (`genAI_usage_extra_credit.txt`)
- `TeamMeetingLogs/MeetingMinutes.md` — Weekly meeting notes

## Running the Application Locally

1. Clone the repository: `git clone https://github.com/TcDouble/Pickup-Finder.git`
2. In `ProjectSourceCode/`, run `npm install`, then start the web server with your Google Maps API key: `PORT=5500 MAPS_API_KEY=<your key> npm start`. The server reads the key from `MAPS_API_KEY`, so it's never saved in the repository. Instead of typing keys each time, you can copy `ProjectSourceCode/.env.example` to `ProjectSourceCode/.env` and fill in `MAPS_API_KEY` and `ANTHROPIC_API_KEY`; `npm start` reads that file, and Git ignores it.
3. Or, without Node: in `ProjectSourceCode/login-and-registration/`, copy `maps-config.example.js` to `maps-config.local.js` and put your key in it (Git ignores this file, so never commit it), then run `python3 -m http.server 5500 --directory ProjectSourceCode` from the repository root.
4. Open `http://localhost:5500/login-and-registration/registration.html` in your browser to create an account, or `http://localhost:5500/login-and-registration/login.html` to sign in.

The application requires its Firebase configuration and the appropriate Google Maps API configuration. The Firebase configuration is already in `ProjectSourceCode/firebase/firebase-config.js` and points to the team's live Firebase project, so accounts and games you create locally are real data. Use port 5500, because the Maps key should be restricted to `http://localhost:5500/*`, and open the pages through the server rather than as files.

The notifier is optional for running the app. To set it up, see `ProjectSourceCode/notifier/README.md`.

## AI Feature: Find me a game

This is our "Responsible GenAI Integration" feature. It recommends games based on what the player types.

### How a player uses it

1. Log in and click **Find me a game** at the top of the sidebar on the home page.
2. Type what you want, for example "casual basketball near campus this weekend", or tap one of the example requests. Tick "Use my location to check distances" if distance matters.
3. Click **Find games**. The panel shows up to 5 games, best match first. Each has a one-line reason from the AI (for example the day, place, and skill level that fit) and a Join button.

### How it works

- The page (`ProjectSourceCode/find-game/find-game.js`) loads the upcoming games that still have open spots (up to 50, the ones you haven't joined) and sends them, with your request, the current date and time, and the sports on your profile, to our server at `POST /api/find-game`.
- The server (`ProjectSourceCode/ai/find-game.js`) asks Claude (model `claude-opus-5-5` by default) to pick the games that match, using a fixed set of instructions (the system prompt in that file). Claude answers in a fixed JSON shape (structured output): the game ids it picked, a reason for each, and a one-sentence note.
- The server keeps only ids that were in the list it sent, so the AI can't invent a game, and the page shows those games with their reasons.

### Responsible use

- **The API key stays on the server.** It's read from `ANTHROPIC_API_KEY` and never sent to the browser or committed.
- **Only what's needed is sent to the AI.** Each game is sent as its sport, title, description, time, place name and address, skill level, open spots, and (only if you tick the box) your distance to it. Player ids, names, emails, and map coordinates are not sent.
- **Player-written text is treated as data.** The prompt tells Claude to ignore instructions inside game titles or descriptions, and the server checks every id it gets back.
- **It's labeled as AI.** Results say they were picked by Claude and that AI can get things wrong, so players check the details before they go.
- **It still works without AI.** If no key is set, the AI is busy, or it doesn't answer, the panel falls back to simple keyword matching (sport, time, and skill words) and says so.
- **Cost is capped.** The server allows 10 searches a minute per visitor and 300 an hour in total.

### Setup and demo

1. In `ProjectSourceCode/`, copy `.env.example` to `.env` and set `ANTHROPIC_API_KEY` (and `MAPS_API_KEY` for the map). Optionally set `FIND_GAME_MODEL` to use another Claude model, such as `claude-haiku-5-5`.
2. Run `npm install` and `PORT=5500 npm start`. The server prints which model the assistant uses, or a warning that it will use keyword matching because no key is set.
3. Open `http://localhost:5500`, log in, and open **Find me a game**.
4. On Render, add `ANTHROPIC_API_KEY` under the service's Environment settings.

`npm run test:unit` includes `test/find-game.spec.js`, which tests the request checks, the prompt, reading Claude's answer, the route, and the keyword fallback with a stand-in for Claude, so it needs no key.

### GenAI tools used

- **In the app:** Claude, through the Anthropic API, picks the games and writes the reasons, as described above.
- **To build it:** We used Claude (Anthropic) through Claude Code to plan and write this feature's code, tests, and documentation, and checked the result by running the tests and the app. The prompts and responses are in `MilestoneSubmissions/genAI_usage_extra_credit.txt`.

## Lab 10 — Automated Testing

The project uses automated tests to verify registration functionality, Firebase security rules, profile picture handling, profile functions, settings, the home page panels, the map pins and filters, the AI assistant, and game creation.

Tests run against Firebase Emulators to prevent modifications to production data. The suite has 217 tests, all passing in Docker as of December 2, 2026.

### Running Tests Locally

Requires Node.js 20+ and Java 21+.

From the `ProjectSourceCode` directory:

1. Run `npm ci` to install dependencies.
2. Run `npm test` to execute the complete test suite.
3. Alternatively, run `npm run test:unit` to execute the unit tests for registration validation, the home page panels, and the web server. These don't need Java or the emulators.

### Running Tests with Docker

From `ProjectSourceCode`, create `.env.test` from `.env.test.example` if necessary.

Run:

`docker compose -p lab10-tests -f docker-compose.test.yaml up --abort-on-container-exit --exit-code-from tests`

After testing, clean up using:

`docker compose -p lab10-tests -f docker-compose.test.yaml down`

### Back-End and Notifier Tests

The backend modules and the notifier have their own test suites, which also run on the Firebase emulators:

- From `ProjectSourceCode/firebase`, run `npm install`, then `npm test`.
- From `ProjectSourceCode/notifier`, run `npm install`, then `npm test`. `npm run test:unit` runs the notifier tests that don't need the emulators.

### Test Results — November 11, 2026

- **33 automated tests passed** in two consecutive Docker runs.
- Confirmed that automated tests detect errors by intentionally introducing a password-storage bug.
- The modified code resulted in 31 passing tests and 2 failing tests.
- Removed the bug and verified that all 33 tests passed again.

### User Acceptance Testing (UAT)

The UAT plan covers three major features:

1. User registration and profile creation.
2. Login and authentication.
3. Game creation and participation.

The plan and its results are in `milestones/uat-plan.md`. All 8 test cases were run on the live site and passed (results recorded December 1, 2026).

## Project Documentation

[Project Google Doc](https://docs.google.com/document/d/1VCmEpDmPPw9EBAju5EfOgMI8p5ca2OstQjfF0AUy2X0/edit?usp=sharing)

[GitHub Repository](https://github.com/TcDouble/Pickup-Finder)

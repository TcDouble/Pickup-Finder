# Meeting Notes — Team 012-4
Last edited:
- 2026-11-29 `<j01001000>`
- 2026-11-18 `<j01001000>`
- 2026-11-17 `<j01001000>`
- 2026-11-12 `<j01001000>`
- 2026-11-11 `<j01001000>`
- 2026-11-4 `<j01001000>`
- 2026-10-28 `<julianrayon-collab>`

Each week lists the agenda, the decisions made, the alternatives discussed, and the follow-up items with their owners. The decisions, alternatives and follow-ups for Weeks 11 to 14 were written up on November 29, 2026, from each week's agenda, the release notes (`MilestoneSubmissions/ReleaseNotes.md`), the issues on the project board, the pull requests and the commit history. Where the record shows it, a follow-up item ends with its status on November 29.

## Week 14 — `November 18, 2026`

### Agenda

- Paul added features to profile page.
- Grayson set difficulty.
- Julian implemented filters to events.
- Jun fixed bugs connecting features with Firebase.
- Thiru checked functionality.
- Since November 10, 2026, the notifier (notifier/) is a Node.js server of ours that runs in a Docker container and connects the database to email, text messages, and desktop notifications. The tests also run in containers (docker-compose.test.yaml). That covers part of both requirements, but the pages still don't go through a server and aren't served from a container.
Ask the TA at the next weekly meeting whether Firebase plus the notifier counts as the server and database, and write the answer in the meeting minutes.
If it doesn't count, the smallest fix is a small Node/Express server in a Docker container that serves the pages in ProjectSourceCode/, plus a docker-compose.yml that starts it. The pages and Firestore code stay the same.
The Firebase emulators can also run in a container for local development, which would cover Docker for the database side.

### Decisions made

- The TA's answer to the question above: Firebase is fine for the final project as long as we adapt the requirements (answer received November 15). We keep Firebase.
- `ProjectSourceCode/index.js`, the small Express server merged on November 17 (#28), is our web server. It serves the pages and the Google Maps key, and it is what we deploy on Render for Lab 12. The notifier and the test suites already run in Docker containers.

### Alternatives discussed

- Count Firebase plus the notifier as the server and the database, with no other changes.
- Add a small Node/Express server in a Docker container that serves the pages, plus a `docker-compose.yml` that starts it. The pages and the Firestore code would stay the same.
- Run the Firebase emulators in a container for local development, which would cover Docker for the database side.

### Follow-up items

The remaining features were split into new issues on the project board, opened on November 19 (#31 to #37), each with one owner.

- Greyson: leave a game (#31). Open. Leaving a game from its map pin works since November 29.
- Jun: players online now (#32) and a friends list (#33). Done November 22 (#38).
- Thiru: search (#34). Open.
- Zhuchen: join a game from its map pin (#35), a Profile settings button (#36), and a global chat (#37). All three closed November 29.
- Zhuchen: check the game pins on the map and close #19. Done November 19 (#29).
- Greyson: finish creating (#20) and editing (#23) a game. The Edit game page loads, saves and cancels games since November 19. Both issues are still open.
- Julian: make the map show only the games that match the filters (#7). Open.
- Paul: check every page at phone width, then close #15. Open.
- Jun: deploy the Firestore rules and indexes (`npm run deploy:rules`), then test ratings, matchmaking and notifications (#13, #17) on the live site. Not done as of November 29.
- Jun: the iOS app (#16). Merged November 19 (#30). The issue is still open.
- Everyone: present on Thursday, December 3, at 11:55 a.m. Every member presents.
- Paul: deploy the site on Render (Lab 12). Done: https://pickup-finder.onrender.com/
- Jun: the project report.
- Paul: the demo video.
- The slides and the UAT run: owners not chosen yet as of November 29.

---

## Week 13 — `November 11, 2026`

### Agenda

- Thiru absent.
- Altaf checked-in with each member.
- Google Maps integration.

### Decisions made

- Google Maps integration: the map on the home page shows the games saved in Firestore as pins and can show the player's own location. The Maps key stays out of Git, and each person keeps it in a local file that Git ignores.
- Nothing from Altaf's check-in needed a follow-up.

### Alternatives discussed

- Where the Google Maps key lives: in a config file committed to the repository, as on November 3 (the key was removed on November 4, #22), or in a local file that Git ignores. We went with the local file. Since November 17, `index.js` can also serve the key from the `MAPS_API_KEY` setting, which is how Render gets it.

### Follow-up items

- Jun: submit the Lab 10 repository link on Canvas by 11:59 p.m. on November 11, as the team's Canvas designee.
- Zhuchen: connect the home page map to the games in Firestore, add location tracking, and write the local key setup (`MAPS_SETUP.md`). Done November 12.
- Jun: get the ratings, matchmaking and notifications back end merged (#25), then build their screens: Rate players, Notifications and Recommended (#13, #17). Back end merged November 12 (#25), screens merged November 16 (#27).
- Paul: profile features (save profile edits, games hosted, password reset email, delete account) and the Profile panel on the home page. Done November 16 and 17.
- Julian: filters for the home page (#7). `filters.js` added November 16 and loaded by `home.js` November 17.
- Greyson: editing a game (#23). The Edit game page was added November 18 and 19.

---

## Week 12 — `November 4, 2026`

### Agenda

- Paul joined remotely. He's at a conference.
- Discussed completion of login/registration, events database. Front end pages need to connect.
- Plan for the week: unit testing, connecting pages and functionalities.
- Designee for Canvas submissions: Jun

### Decisions made

- Jun is the team's designee for Canvas submissions.
- We stay on Firebase: Firebase Authentication for login and registration, and Firestore for profiles and games. The PostgreSQL drafts are retired.
- This week: unit tests for Lab 10, and connecting the front-end pages to Firebase.

### Alternatives discussed

- For the Lab 10 tests: the lab's PostgreSQL test setup (the first version of `docker-compose.test.yaml`, #24) or the Firebase emulators. We went with the emulators after the TA said on November 8 that Firebase is fine for Lab 10 if the tests are adapted.

### Follow-up items

- Zhuchen: the Lab 10 Docker test setup and the `.env.test.example` template. Done November 5 (#24).
- Julian: the Mocha and Chai packages for the tests. Done November 5.
- Jun: the Lab 10 tests on the Firebase emulators (a unit test for the sign-up checks, a good and a bad sign-up test, and extra credit tests for creating a game). Done November 8.
- Julian: the UAT plan. Done November 9. Greyson added issue numbers, the app's real error messages and a game location on November 11.
- Paul: connect the login and registration pages, then a global `style.css` for every page (#15). Done November 4 and November 11.
- Thiru: move the create-game page into its own folder, then rebuild the home page to match the map wireframe. Done November 4 and November 10.

---

## Week 11 — `October 28, 2026`

### Agenda

- First Meeting: Discussed progress on wireframe and potential risks of firebase database, and future workload split.

### Decisions made

- Build on Firebase (Firebase Authentication and Firestore) instead of PostgreSQL with our own server. Paul added the shared Firebase config the next day (October 29), and the TA later OK'd Firebase for Lab 10 (November 8) and for the final project (November 15).

### Alternatives discussed

- PostgreSQL with our own Node/Express server in Docker (the course's template, and Jun's first database plan), or Firebase with no server of our own (Paul's plan from October 27).
- The risk with Firebase: the course asks for a server that connects the pages to the database and for Docker containers, so we need to ask the TA whether Firebase counts.

### Follow-up items

- Everyone: write two user stories with acceptance criteria and story points, and do the Lab 9 extra credit (#9, #10). Both closed November 10.
- Paul: the shared Firebase config. Done October 29.
- Paul: the login page (#4). Merged November 2 (#18).
- Julian: the registration page and the user database (#5, #12). Registration creates accounts since November 2.
- Jun and Thiru: the events database (#6). The Firestore events back end and the create-game page that saves games were added November 3.
- Zhuchen: Google Maps on the home page (#2). Added November 3.
- Thiru: the wireframe prototype (#8). Closed November 3.
- Ask the TA whether Firebase counts as the server and database. The TA OK'd Firebase for Lab 10 on November 8 and for the final project on November 15 (see Week 14).

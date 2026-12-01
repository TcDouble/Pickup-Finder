# Global chat

Sign in and select **Global chat** in the home sidebar (or visit
`login-and-registration/home.html?panel=chat`). All signed-in players share this
room. Enter sends; Shift+Enter adds a line. The panel shows the latest 50
messages, with names, local timestamps, and your messages on the right.
Messages are plain text, up to 500 characters. Failed sends keep the draft.

## Data and access

`firebase/chat.js` stores documents in `globalMessages`:

| Field | Value |
| --- | --- |
| `senderId` | Authenticated user's UID |
| `senderName` | Display name from `users/{uid}` at send time |
| `text` | Nonempty trimmed message, at most 500 characters |
| `createdAt` | Firestore server timestamp |

The rules require authentication for reads, a matching UID and profile name
for writes, and the server timestamp. Clients cannot edit or delete messages.
Names are not unique across profiles; the UID identifies the sender. HTML in
messages or names is displayed as text. A single-field `createdAt` index is
sufficient; no composite index is needed. The query limits displayed history
to 50 messages; it does not delete older messages from Firestore.

The listener runs while the chat panel is open and stops on close, sign-out or
page exit. Cached history is labeled while reconnecting. Sending uses a
transaction and requires a connection. This first version has no moderation,
attachments, private rooms or server-enforced rate limiting.

## Enable on the live project

The new collection remains inaccessible until these Firestore rules are deployed.
After reviewing the complete rules file, run from `ProjectSourceCode` with an
authorized Firebase CLI account:

```sh
npx firebase deploy --config firebase/firebase.json --project sport-pick-up-app-team-4 --only firestore:rules
```

This replaces the live project's rules. Publish the updated frontend through
the project's usual deployment workflow too. No new API key or secret is needed.

## Verify locally

From `ProjectSourceCode/firebase`, install dependencies with `npm ci`, then run
`npm test`. The normal backend suite includes `tests/chat.test.js`, which checks
two-user realtime delivery, recent-history ordering and limit, unsubscribe,
draft validation, profile names, anonymous access, spoofing, invalid fields,
timestamps, and forbidden edits/deletes. It uses only `demo-pickup-finder` on
the local emulators, never production data.

To run just chat from that directory:

```sh
npx firebase emulators:exec --only auth,firestore --project demo-pickup-finder "node --import ./tests/register-loader.js --test tests/chat.test.js"
```

Browser checks: open two signed-in sessions, exchange messages, close/reopen
chat, try whitespace and 500-character messages, toggle the connection, and
check a narrow screen. Verify HTML-looking messages render literally and that
an error preserves the draft. Use test accounts/emulators for test messages.

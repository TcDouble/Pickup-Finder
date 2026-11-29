// Real chat API and adversarial writes against the local Firestore rules.
import { after, before, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { assertFails, assertSucceeds } from "@firebase/rules-unit-testing";
import { collection, deleteDoc, doc, getDoc, getDocs, serverTimestamp, setDoc, Timestamp, updateDoc, writeBatch } from "firebase/firestore";
import { closeAll, signedInAs, signedOut, startTestEnv } from "./helpers.js";

let env, alice, bob, unfinished, nobody;
const as = (uid) => env.authenticatedContext(uid).firestore();
const message = (overrides = {}) => ({ senderId: "alice", senderName: "Alice", text: "Anyone playing today?", createdAt: serverTimestamp(), ...overrides });
const write = (data, uid = "alice") => setDoc(doc(collection(as(uid), "globalMessages")), data);

before(async () => {
  env = await startTestEnv();
  [alice, bob, unfinished] = await Promise.all(["Alice", "Bob", "Unfinished"].map(signedInAs));
  nobody = await signedOut();
});
beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    for (const [uid, name] of [["alice", "Alice"], ["bob", "Bob"], [alice.uid, "Alice"], [bob.uid, "Bob"]]) {
      await setDoc(doc(db, "users", uid), { displayName: name });
    }
  });
});
after(async () => {
  await closeAll([alice, bob, unfinished, nobody]);
  await env.cleanup();
});

test("signed-in players can send and read the shared room", async () => {
  await assertSucceeds(write(message()));
  const snapshot = await assertSucceeds(getDocs(collection(as("bob"), "globalMessages")));
  assert.equal(snapshot.size, 1);
});

test("anonymous clients cannot read or send", async () => {
  const db = env.unauthenticatedContext().firestore();
  await assertFails(getDocs(collection(db, "globalMessages")));
  await assertFails(setDoc(doc(collection(db, "globalMessages")), message()));
  await assert.rejects(nobody.sendGlobalMessage("Hi"), /Sign in/);
  assert.throws(() => nobody.watchGlobalMessages(() => {}, () => {}), /Sign in/);
});

test("cannot spoof a sender UID, profile name, or server timestamp", async () => {
  await assertFails(write(message({ senderId: "bob" })));
  await assertFails(write(message({ senderName: "Bob" })));
  await assertFails(write(message({ createdAt: Timestamp.fromMillis(1) })));
  await assertFails(write(message({ senderId: "unfinished" }), "unfinished"));
  await assert.rejects(unfinished.sendGlobalMessage("Hello"), /Finish your profile/);
});

test("rules reject empty, whitespace, oversized, non-text and unexpected fields", async () => {
  for (const text of ["", "   ", "\n\t\r ", "\u3000\u00a0", "x".repeat(501), 123, null]) {
    await assertFails(write(message({ text })));
  }
  await assertFails(write(message({ admin: true })));
  const missing = message();
  delete missing.createdAt;
  await assertFails(write(missing));
  await assertSucceeds(write(message({ text: "x".repeat(500) })));
  await assertSucceeds(write(message({ text: "你好！\nLet's play 🏀" })));
});

test("messages cannot be edited or deleted, including by their sender", async () => {
  const ref = doc(as("alice"), "globalMessages", "immutable");
  await setDoc(ref, message());
  await assertFails(updateDoc(ref, { text: "changed" }));
  await assertFails(deleteDoc(ref));
  await assertFails(updateDoc(doc(as("bob"), "globalMessages", "immutable"), { text: "changed" }));
});

test("API validates drafts, trims text and takes the current name from the profile", async () => {
  for (const text of [" \n", null, "x".repeat(501)]) await assert.rejects(alice.sendGlobalMessage(text));
  await setDoc(doc(as(alice.uid), "users", alice.uid), { displayName: "New name" });
  const id = await alice.sendGlobalMessage("  <img src=x onerror=alert(1)>\n你好  ");
  const data = (await getDoc(doc(as(bob.uid), "globalMessages", id))).data();
  assert.equal(data.text, "<img src=x onerror=alert(1)>\n你好");
  assert.equal(data.senderId, alice.uid);
  assert.equal(data.senderName, "New name");
  assert.ok(data.createdAt instanceof Timestamp);
});

async function eventually(check) {
  const deadline = Date.now() + 8000;
  while (!check()) {
    if (Date.now() > deadline) throw new Error("Timed out waiting for live chat");
    await new Promise((resolve) => setTimeout(resolve, 30));
  }
}

test("two users receive new messages live; unsubscribing stops delivery", async () => {
  let a = [], b = [], failure, calls = 0;
  const stopA = alice.watchGlobalMessages((rows) => { a = rows; calls++; }, (err) => { failure = err; });
  const stopB = bob.watchGlobalMessages((rows) => { b = rows; }, (err) => { failure = err; });
  try {
    const first = await alice.sendGlobalMessage("Hello Bob");
    await eventually(() => a.some((m) => m.id === first) && b.some((m) => m.id === first));
    const second = await bob.sendGlobalMessage("Hello Alice");
    await eventually(() => a.some((m) => m.id === second) && b.some((m) => m.id === second));
    assert.ok(a.every((m) => m.createdAt instanceof Date));
    stopA();
    const before = calls;
    const third = await bob.sendGlobalMessage("See you at the court");
    await eventually(() => b.some((m) => m.id === third));
    assert.equal(calls, before);
    assert.equal(failure, undefined);
  } finally { stopA(); stopB(); }
});

test("history loads only the latest 50 and displays them oldest first", async () => {
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    const batch = writeBatch(db);
    for (let i = 0; i < 60; i++) {
      batch.set(doc(db, "globalMessages", `history-${i}`), message({ text: `Message ${i}`, createdAt: Timestamp.fromMillis(1000 + i) }));
    }
    await batch.commit();
  });
  let rows, failure;
  const stop = bob.watchGlobalMessages((value, meta) => { if (!meta.fromCache) rows = value; }, (err) => { failure = err; });
  try {
    await eventually(() => rows || failure);
    assert.equal(failure, undefined);
    assert.equal(rows.length, 50);
    assert.equal(rows[0].text, "Message 10");
    assert.equal(rows[49].text, "Message 59");
  } finally { stop(); }
});

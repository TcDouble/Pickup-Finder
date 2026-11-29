// One shared room for all signed-in players. Names are snapshots of the
// sender's profile at send time; Firestore rules verify the name and UID.
import { auth, db } from "./firebase-config.js";
import {
  collection, doc, limit, onSnapshot, orderBy, query, runTransaction, serverTimestamp,
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

export const MAX_MESSAGE_LENGTH = 500;
export const CHAT_HISTORY_LIMIT = 50;

function requireUser() {
  if (!auth.currentUser) throw new Error("Sign in to use Global chat.");
  return auth.currentUser;
}

export async function sendGlobalMessage(value) {
  const user = requireUser();
  const text = typeof value === "string" ? value.trim() : "";
  if (!text) throw new Error("Write a message first.");
  if (text.length > MAX_MESSAGE_LENGTH) {
    throw new Error(`Keep your message under ${MAX_MESSAGE_LENGTH + 1} characters.`);
  }
  const ref = doc(collection(db, "globalMessages"));
  // A transaction also avoids queuing an offline send that looks like a
  // failure and later arrives a second time when the user retries.
  await runTransaction(db, async (tx) => {
    const profile = await tx.get(doc(db, "users", user.uid));
    if (!profile.exists()) throw new Error("Finish your profile before sending messages.");
    tx.set(ref, {
      senderId: user.uid,
      senderName: profile.data().displayName,
      text,
      createdAt: serverTimestamp(),
    });
  });
  return ref.id;
}

/** Latest 50 messages, displayed oldest first. Call the returned cleanup on close. */
export function watchGlobalMessages(onChange, onError) {
  requireUser();
  const recent = query(collection(db, "globalMessages"), orderBy("createdAt", "desc"), limit(CHAT_HISTORY_LIMIT));
  return onSnapshot(recent, { includeMetadataChanges: true }, (snapshot) => {
    onChange(snapshot.docs.map((entry) => {
      const data = entry.data({ serverTimestamps: "estimate" });
      return {
        ...data,
        id: entry.id,
        createdAt: data.createdAt?.toDate() ?? null,
        pending: entry.metadata.hasPendingWrites,
      };
    }).reverse(), { fromCache: snapshot.metadata.fromCache });
  }, onError);
}

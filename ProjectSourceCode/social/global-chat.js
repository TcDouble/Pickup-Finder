import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { auth } from "../firebase/firebase-config.js";
import { MAX_MESSAGE_LENGTH, sendGlobalMessage, watchGlobalMessages } from "../firebase/chat.js";
import { el } from "../assets/panel-helpers.js";

const panel = document.getElementById("panel-chat");
const list = document.getElementById("chat-messages");
const status = document.getElementById("chat-status");
const error = document.getElementById("chat-error");
const form = document.getElementById("chat-form");
const input = document.getElementById("chat-input");
const send = document.getElementById("chat-send");
const retry = document.getElementById("chat-retry");
const counter = document.getElementById("chat-count");
let user = null;
let unsubscribe = null;
let generation = 0;
let sending = false;
let loaded = false;
let fromCache = true;
let count = 0;
let pageActive = true;

function controls() {
  input.disabled = !user || sending;
  send.disabled = !user || !loaded || sending || !navigator.onLine || !input.value.trim();
  send.textContent = sending ? "Sending…" : "Send";
  counter.textContent = `${input.value.length} / ${MAX_MESSAGE_LENGTH}`;
}

function showStatus() {
  if (!navigator.onLine) status.textContent = "You are offline. Reconnect to send messages.";
  else if (!loaded) status.textContent = "Connecting to Global chat…";
  else if (fromCache) status.textContent = "Connecting… Showing saved messages.";
  else status.textContent = count ? "Latest 50 messages · Everyone signed in can read this room." : "No messages yet. Say hello!";
  controls();
}

function stop() {
  generation++;
  unsubscribe?.();
  unsubscribe = null;
  loaded = false;
  controls();
}

function chatError(err) {
  if (err?.code === "permission-denied") return "Chat access was denied. Sign in again; if this continues, the site's chat rules may need to be deployed.";
  if (["unavailable", "deadline-exceeded"].includes(err?.code)) return "Cannot reach chat. Check your connection and try again.";
  return err?.code ? "Chat is unavailable. Please try again." : err?.message || "Chat is unavailable. Please try again.";
}

function sync() {
  if (panel.hidden || !user || !pageActive) {
    stop();
    return;
  }
  if (unsubscribe) return;
  const active = ++generation;
  list.replaceChildren();
  error.textContent = "";
  retry.hidden = true;
  showStatus();
  unsubscribe = watchGlobalMessages((messages, metadata) => {
    if (active !== generation) return;
    const atBottom = !loaded || list.scrollHeight - list.scrollTop - list.clientHeight < 60;
    const anchor = [...list.children].find((node) => node.offsetTop >= list.scrollTop);
    const anchorOffset = anchor ? anchor.offsetTop - list.scrollTop : 0;
    const old = new Map([...list.children].map((node) => [node.dataset.id, node]));
    const ids = new Set(messages.map((message) => message.id));
    for (const [id, node] of old) if (!ids.has(id)) node.remove();
    for (const message of messages) {
      let node = old.get(message.id);
      if (!node) {
        node = el("article", { class: `chat-message${message.senderId === user.uid ? " chat-message-own" : ""}`, "data-id": message.id },
          el("div", { class: "chat-message-meta" },
            el("strong", {}, message.senderName, message.senderId === user.uid ? " (you)" : ""),
            el("time")),
          el("p", { class: "chat-message-text" }, message.text));
      }
      const time = node.querySelector("time");
      time.textContent = message.pending ? "Sending…" : message.createdAt?.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) ?? "";
      if (message.createdAt) {
        time.dateTime = message.createdAt.toISOString();
        time.title = message.createdAt.toLocaleString();
      }
      // Avoid re-announcing the whole history in the live log on each update.
      const index = messages.indexOf(message);
      if (list.children[index] !== node) list.insertBefore(node, list.children[index] ?? null);
    }
    loaded = true;
    fromCache = metadata.fromCache;
    count = messages.length;
    showStatus();
    if (atBottom) list.scrollTop = list.scrollHeight;
    else if (anchor?.isConnected) list.scrollTop = anchor.offsetTop - anchorOffset;
  }, (err) => {
    if (active !== generation) return;
    stop();
    status.textContent = "Chat could not connect.";
    error.textContent = chatError(err);
    retry.hidden = false;
  });
}

onAuthStateChanged(auth, (nextUser) => {
  stop();
  user = nextUser;
  input.value = "";
  list.replaceChildren();
  sync();
});
// Covers sidebar clicks, close buttons and notification/deep-link navigation.
new MutationObserver(sync).observe(panel, { attributes: true, attributeFilter: ["hidden"] });
retry.addEventListener("click", sync);
input.maxLength = MAX_MESSAGE_LENGTH;
input.addEventListener("input", controls);
input.addEventListener("keydown", (event) => {
  if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
    event.preventDefault();
    if (!send.disabled) form.requestSubmit();
  }
});
form.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (send.disabled) return;
  const sender = user.uid;
  sending = true;
  error.textContent = "";
  controls();
  try {
    await sendGlobalMessage(input.value);
    if (user?.uid === sender) {
      input.value = "";
      list.scrollTop = list.scrollHeight;
    }
  } catch (err) {
    if (user?.uid === sender) error.textContent = chatError(err); // keep the draft for retry
  } finally {
    sending = false;
    controls();
    if (!panel.hidden && user?.uid === sender) input.focus();
  }
});
window.addEventListener("offline", showStatus);
window.addEventListener("online", () => { showStatus(); sync(); });
window.addEventListener("pagehide", () => { pageActive = false; stop(); });
window.addEventListener("pageshow", () => { pageActive = true; sync(); });
controls();

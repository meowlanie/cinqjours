// Bridge content script injected into cinqjours.app (and localhost during dev).
// Relays messages between the page and the extension's background service worker.

function contextAlive() {
  try {
    return Boolean(chrome.runtime && chrome.runtime.id);
  } catch {
    return false;
  }
}

function notifyStale() {
  window.postMessage({ type: "cjq:stale" }, "*");
}

window.addEventListener("message", (e) => {
  const d = e.data;
  if (!d || typeof d !== "object") return;
  if (d.type !== "cjq:need-captions" && d.type !== "cjq:ping" && d.type !== "cjq:targetLang") {
    return;
  }
  // A content script from an older copy of the extension keeps listening after
  // Chrome reloads or updates the extension, but its runtime is dead. Tell the
  // page so it stops waiting and asks for a refresh, instead of throwing.
  if (!contextAlive()) {
    if (d.type === "cjq:need-captions" || d.type === "cjq:ping") notifyStale();
    return;
  }
  if (d.type === "cjq:need-captions") {
    try {
      chrome.runtime.sendMessage(
        {
          type: "cjq:need-captions",
          videoId: d.videoId,
          targetLang: d.targetLang,
          requestId: d.requestId,
        },
        () => {
          void chrome.runtime.lastError;
        }
      );
    } catch {
      notifyStale();
    }
  } else if (d.type === "cjq:ping") {
    window.postMessage({ type: "cjq:pong" }, "*");
  } else if (d.type === "cjq:targetLang") {
    try {
      chrome.storage.local.set({ targetLang: d.targetLang });
    } catch {
      /* ignore */
    }
  }
});

chrome.runtime.onMessage.addListener((msg) => {
  if (!msg) return;
  if (msg.type === "cjq:captions") {
    window.postMessage(
      { type: "cjq:captions", requestId: msg.requestId, rawTrack: msg.rawTrack, title: msg.title },
      "*"
    );
  } else if (msg.type === "cjq:import") {
    window.postMessage(
      { type: "cjq:import", videoId: msg.videoId, title: msg.title, rawTrack: msg.rawTrack },
      "*"
    );
  } else if (msg.type === "cjq:error") {
    window.postMessage(
      { type: "cjq:error", videoId: msg.videoId, code: msg.code, detail: msg.detail },
      "*"
    );
  }
});

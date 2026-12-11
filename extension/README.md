# Cinq jours Youtube Assistant

Companion browser extension (Chrome/Edge, Manifest V3) that imports a signed-in
YouTube video and its captions into Cinq jours with **one click** — for videos
the app's unauthenticated importer cannot read from its server IP.

## Install (load unpacked)

You can download a versioned ZIP from the **Extension** button in the app header.
Unzip it first, then select the extracted folder below.

1. Chrome/Edge: open `chrome://extensions` (Edge: `edge://extensions`) and enable
   **Developer mode**.
2. Click **Load unpacked** and select this `extension/` folder.
3. The toolbar icon appears.

## Use

1. In the browser, open a YouTube **watch** page while signed in to YouTube.
2. Click the extension icon.
3. The extension reads the available caption tracks, auto-selects your Cinq jours
   target language (else the first manual track), fetches the caption text using
   your YouTube session, and opens cinqjours.app/app with the video + transcript imported.

### Paste-link fallback

On cinqjours.app/app you can also paste a YouTube link and click **Import**. If the
normal importer cannot reach the captions (login required), the app asks this
extension for them — still using your signed-in YouTube session.

## Notes

- The app is reached at `https://cinqjours.app/app` (and `http://localhost:3000/app`
  during local development); the bare origin is the public home page. Captions
  travel from your browser, through the extension,
  to the page via `postMessage`. Gated caption URLs need a Web PoToken, which the
  extension requests from the app's `/api/transcribe?videoId=…` endpoint; no
  caption text is sent to that endpoint.
- No video file is downloaded — the app references the video by its YouTube ID and
  imports the transcript. Inline playback depends on YouTube's embed policy.
- Security: the extension only acts on the `cjq:*` messages it injects into
  cinqjours.app. The only persisted value is your Cinq jours target language in
  `chrome.storage.local`. It asks for no tab from another site: reads are
  limited to YouTube watch pages, cinqjours.app and localhost, so Chrome shows
  no "read and change all your data on all websites" warning.

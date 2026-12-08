# Cinq jours

A five-day language learning routine, built from content you actually want to watch.

Cinq jours turns any YouTube video into a structured five-day study plan. Import a video once, and its transcript becomes the raw material for every exercise that follows.

## The Five-Day Routine

**Day 1 — Summary**
Summarise the source material, get AI correction against the original text.

**Day 2 — Pronunciation**
Listen to a passage, record your repetition, and play it back to compare.

**Day 3 — Grammar & Vocabulary**
Practice with exercises generated directly from your imported text.

**Day 4 — Writing**
Write on a theme drawn from the source, with AI correction.

**Day 5 — Speaking**
Record a mini-presentation and get AI feedback.

## Core Features

**Source**
Import any YouTube video — its transcript (subtitles) is retrieved automatically and becomes the foundation for all five days. Click any word for a contextual definition, or highlight a phrase to save it straight to your Notebook (vocabulary, sentences, corrections).

**Journal**
Write daily entries with AI correction, and record them as audio.

## Languages

Cinq jours supports four languages — French, German, English, and Chinese — for the target language, translation language, and interface, so you can mix and match based on what you're learning and how you think.

[Try Cinq jours →](https://cinqjours.app)

## Google Drive sync

Progress syncs between devices through the user's own Google Drive. There is no
account system and no database: each browser holds one refresh token in an
httpOnly cookie, and the app writes a single JSON document to the hidden
`appDataFolder` (scope `drive.appdata`). Voice recordings do not sync.

Sync runs when the app opens, when it regains focus, about 8 seconds after an
edit, every 60 seconds while open, and from **Sync now** in settings. It is not
live: two devices open at the same time reconcile on the next trigger. Merges are
three-way and per item; the newest version wins, the older one is kept in a
snapshot in Drive and can be downloaded from the conflict notice in settings.

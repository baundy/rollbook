# AURA: Autonomous Unified Reasoning Assistant

Your Rollbook app, grown into a personal dashboard. Plain HTML, CSS and JavaScript: no build step, nothing to install.

## Update your live app without losing data
1. In the old app, open Settings > **Back up** and keep the file.
2. In the **same** GitHub repository, choose *Add file > Upload files*, drag in the new files, commit.
   Keep your existing `firebase-config.js` (it holds your sync settings; it is not in the update).
3. Wait a minute or two, then reopen the app. Close and reopen once more if the old screen appears.
4. Do this before using sync again, and update **both** devices: old Rollbook does not sync the new kinds of record.

Do not rename the repository or change the web address. The browser ties your records to that address.
If you open the app some other way (a new address, or double-clicking `index.html`), it starts empty: use **Restore**.

## College updates (Gmail and Classroom)
`backend/worker.js` is a Cloudflare Worker (read-only). Create a Worker, paste the file in, deploy, then add
`COMPOSIO_API_KEY` (as a **Secret**), `FIREBASE_PROJECT_ID`, `ALLOWED_EMAIL` (the Google account you sign in to AURA with)
and `ALLOWED_ORIGIN` (`https://YOURNAME.github.io`, no path). In AURA: Settings > College updates.
Updates are fetched when you open the app (at most hourly) or press Import now.

## Run it on your computer
In this folder run `python -m http.server 8000`, then open http://localhost:8000.

## Files
| File | What it does |
|---|---|
| `index.html`, `style.css` | Page skeleton and all styling (theme colours are at the top) |
| `store.js` | Stored data, merging, attendance formulas, recurring tasks, files |
| `ui.js` | Reusable pieces: icons, cards, the add/edit form |
| `home.js` | Dashboard and daily briefing |
| `academics.js` | Attendance, timetable, exams, IA marks, absences, semesters, arrears |
| `modules.js` | Tasks, Calendar, Knowledge, Inbox, Personal |
| `system.js` | Assistant, automations, settings, backup |
| `app.js` | Navigation, search, events, sync; starts the app |
| `sw.js`, `manifest.webmanifest` | Installing and offline use |
| `tests/test.py` | Browser test using made-up old Rollbook data |

## Your data
- Same storage keys as Rollbook (`rollbook`, `rollbook:prefs`). Subjects are unchanged; new records go in a new `items` section.
- On first run AURA keeps a copy of the old data (Settings > Original Rollbook copy).
- Attached files stay on the device where you added them. They are included in backups but not synced.
- Settings (theme, target, semester dates, permissions) are per device and not in backups.
- Attendance is one mark per subject per day, as before.

## Not built yet
- AI model, document reading and semantic search
- Gmail, WhatsApp, Google Calendar, Google Drive, Composio
- Anything that runs while the app is closed

These need a small **backend** (a server you control) to hold API keys. `TOOLS` in `system.js` is the list of
actions an AI would be allowed to call; permission checks must be repeated on that server.

## Link PC and phone (sync)
1. At console.firebase.google.com create a project (free Spark plan) and add a **Web app**.
2. Put its config in `firebase-config.js` as `window.FIREBASE_CONFIG = {...};`
3. Authentication: enable **Google**, and add `YOURNAME.github.io` to Authorized domains.
4. Firestore: create a database and publish these rules:

```
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /users/{uid} {
      allow read, write: if request.auth != null && request.auth.uid == uid;
    }
  }
}
```

The config values are meant to be public. The rules above keep your data private.

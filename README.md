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

## AI assistant
In the Worker, open **Bindings > Add > Workers AI** and name it `AI`. No extra key is needed. The free daily
allowance stops for the day when used up. The model can only reply with text.

## Tasks from mail, documents and background alerts
- **Tasks from mail:** Automations > Tasks from messages > Ask me first. Or press Find tasks in Inbox. Only the subject and preview are read.
- **Documents:** add a file under Knowledge. PDF, Word and Excel are read by the backend (5 MB max); PowerPoint and text in the browser.
- **Background alerts:** in the Worker add a **KV namespace** binding named `STORE` and a **Cron Trigger** `0 */3 * * *`
  (every 3 hours, to stay within Composio's free allowance). Then Settings > College updates > Turn background alerts on.

## Attendance from a screenshot
Academics > **Update from screenshot** (or Scan attendance on Home). Subjects are matched by subject code. Check the
figures, set the date they run up to, and confirm. Marks you make after that date are added on top.
The image goes to your Worker, which reads it with a Cloudflare vision model and does not store it.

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
- AI actions that change records, and meaning-based (semantic) search
- Gmail, WhatsApp, Google Calendar, Google Drive, Composio
- Custom automation rules, app lock, syncing of attached files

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

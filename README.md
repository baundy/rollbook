# Rollbook: setup

## 1. Put it online (needed to install it)
1. Create a free GitHub account and a new **public** repository called `rollbook`.
2. "Add file > Upload files", drag in every file from this folder, commit.
3. Settings > Pages > Deploy from a branch > `main` / root > Save.
4. After a minute or two it is live at `https://YOURNAME.github.io/rollbook/`.

## 2. Link PC and phone (sync)
1. Go to console.firebase.google.com and create a project (free Spark plan).
2. Add a **Web app** (the `</>` icon). Copy the `firebaseConfig = {...}` object.
3. In GitHub, edit `firebase-config.js` so it reads `window.FIREBASE_CONFIG = {...your object...};`
4. Authentication > Sign-in method > enable **Google**.
5. Authentication > Settings > Authorized domains > add `YOURNAME.github.io`.
6. Firestore Database > Create database (production mode), then set Rules to this and Publish:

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

The config values are meant to be public. The rules above are what keep your data private.

## 3. Install
- **PC (Chrome or Edge):** open your link, click the install icon in the address bar.
- **Android (Chrome):** open your link, menu > Add to Home screen > Install.

Then on both: Settings (gear) > Sign in with Google, using the same account.

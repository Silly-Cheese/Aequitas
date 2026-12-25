# Aequitas 1.0 — one-time release and bootstrap

Aequitas is a private, fictional judicial simulator. The entire game lives in this repository. The site is hosted by **GitHub Pages**, and the backend is **Firebase Authentication, Cloud Functions and Firestore**. No Storage service, external AI API, service-account key or public signup.

## 1. Merge the final generation

Merge the **single cumulative Generation 5 release PR into main**. It contains all five generations. Do not merge the earlier stacked PRs individually: Generation 1's historical workflow predates the final manual-only release policy. The release workflow verifies local builds and runs the disposable Firebase emulator integration test. Nothing publishes automatically upon merge.

Verify the GitHub Actions checks before proceeding. The release job only publishes Pages when manually dispatched on main, and requires the build and isolated emulator checks.

## 2. Set up Firebase once

Open https://console.firebase.google.com/project/aequitas-ae21e/overview.

1. Authentication → Sign-in method: enable **Email/Password**.
2. Authentication → Users: add only your own game account. Copy its **UID** (not your email or password).
3. Authentication → Settings → Authorized domains: add `silly-cheese.github.io`.
4. Firestore Database: create the default database in locked/production mode if it does not already exist.
5. Functions deployment requires a project on the Firebase Blaze billing plan. Configure billing alerts/budget separately. No Storage setup is required.

## 3. Deploy Firebase (PowerShell)

Install Git and Node.js 22. From a PowerShell terminal:

```powershell
git clone https://github.com/Silly-Cheese/Aequitas.git
cd Aequitas
git switch main
git pull --ff-only
npm ci
npm ci --prefix functions
npm run check
npx -y firebase-tools@16.0.1 login
npx -y firebase-tools@16.0.1 deploy --project aequitas-ae21e --only firestore:rules,firestore:indexes,functions
```

When the CLI asks for **OWNER_UID**, paste the single Firebase Authentication UID. You can instead create `functions/.env.aequitas-ae21e` with one line, `OWNER_UID=the_UID_from_Firebase`, before deploying (the file is ignored by Git). Do not change the UID after initialization without a planned migration. The callable Functions compare the account UID to the configured value and the persistent owner record. No first-visitor ownership claim.

If the project already has a different live application/database, stop and verify before deploying rules or functions. This release expects the new Aequitas project specified above.

## 4. Publish GitHub Pages

In https://github.com/Silly-Cheese/Aequitas/settings/pages select **GitHub Actions** as the source.

In the repository's Actions tab, choose **Verify and deploy GitHub Pages**, select **Run workflow**, select `main`, then run. Wait for the successful Pages deployment and open:

https://silly-cheese.github.io/Aequitas/

## 5. The entire in-game bootstrap

Sign in with the single Firebase account you created. The judge name defaults to Christopher Shelley; change it if desired. Click **Initialize Judicial System** once.

That is it. The server transaction creates the owner record, configuration, numbered starter cases, pending motions, court directories, statutes, templates, fictional counsel, scheduled proceedings, case material and automated case intake. Repeated initialization is idempotent. Never edit Firestore ownership or counters by hand.

## Verify the first session

- Sign in and confirm you see four starter cases and two pending motions.
- Open Judicial Worklist and one case's Documents tab; draft and save a ruling without issuing it until reviewed.
- Advance the simulation day and confirm counsel activity appears.
- Use a new signed/issued judgment to register an appeal. File both briefs, submit, record panel votes, write the opinion and issue a mandate.
- Track a written order in Compliance and print a case packet locally if desired.
- Do not sign in as any other user; the owner is the only account authorized by both server and Firestore rules.

## Optional isolated emulator verification

Requires Node.js 22, JDK 25+, and Firebase CLI 16.0.1. Use only the disposable `demo-aequitas` project.

```powershell
Set-Content -Path functions/.env.local -Value "OWNER_UID=emulator-owner"
npx -y firebase-tools@16.0.1 emulators:exec --project demo-aequitas --only auth,firestore,functions "node tests/emulator-paperwork.mjs"
Remove-Item functions/.env.local
```

For interactive development, use the demo project explicitly when starting Firebase emulators; set `$env:VITE_USE_EMULATORS="true"` before `npm run dev`. Production builds never use emulators. The browser is configured for the demo project when development emulation is enabled.

No live Firebase deployment, Pages publication, account creation or initialization has been performed during the five development generations. Security rules are prototype owner-only rules; verify the isolated emulator test and review the callable authorization model before opening the application for production use.

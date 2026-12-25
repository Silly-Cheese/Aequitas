# Aequitas — Generation 1
A private, single-player judicial administration simulator. All cases, people and laws are fictional. This is not a real court system or legal advice.

## What works now
- Owner-only Firebase Email/Password sign-in; no self-registration UI and no role management.
- One-button, transactional institution initialization; repeated initialization returns the existing institution, without duplicating records.
- Four initial fictional cases, four courts, clerk/prosecution/defense personnel, an introductory charter, initial filings, clerk notices and scheduled proceedings.
- Searchable persistent case registry; jurisdiction validation; automatic, transactional case numbering; manual case creation and case-status transitions.
- Case file viewer and permanent clerk records, chambers notes, correspondence and filing records.
- Proceeding scheduling, completion/cancellation and overdue display; no closure while scheduled proceedings remain.
- Simulation clock (advance 1–30 days), clerk inbox, audit register and editable judge display name.
- Responsive judicial chambers UI with no external AI or Firebase Storage.

Generation 2 will add formal document drafting, revisions, signatures, rulings, verdicts and printable forms. Generation 3 will add autonomous fictional litigation and substantive hearing/trial simulation. Generation 4 will expand appeals and precedent; Generation 5 will expand and refine the institution.

## First deployment (one time)

### Firebase Console
1. Open [Aequitas Firebase console](https://console.firebase.google.com/project/aequitas-ae21e/overview).
2. Under Authentication > Sign-in method, enable **Email/Password**. Under Users, add your own account with an email/password. Copy that user's **UID**. Do not add other users. The backend independently rejects all UIDs except the one you configure.
3. Under Authentication > Settings > Authorized domains, add `silly-cheese.github.io` (and `localhost` for local development if needed).
4. Create the default Cloud Firestore database using the standard Native-mode database if one does not exist. Use production/locked rules until these rules are deployed.
5. Firebase Cloud Functions deployment requires the Firebase Blaze billing plan. Review billing alerts/budgets in Google Cloud; no paid AI or Storage is needed. The Functions limit scales to at most two instances per function, but billing still depends on usage.

### PowerShell (Windows)
Install Node.js 22 and Git first. Then, after the Generation 1 PR is merged:

```powershell
git clone https://github.com/Silly-Cheese/Aequitas.git
cd Aequitas
npm ci
npm ci --prefix functions
npm run check
npx -y firebase-tools@latest login
npx -y firebase-tools@latest use aequitas-ae21e
npx -y firebase-tools@latest deploy --only firestore:rules,firestore:indexes,functions
```

When the Firebase CLI requests `OWNER_UID`, paste the UID from Authentication. This is an identity identifier, not a password. Alternatively set it in `functions/.env.aequitas-ae21e` based on `functions/.env.example` (the file is ignored by Git). Do not use a public bootstrap secret or let the first arbitrary visitor claim ownership. Do not change OWNER_UID after initialization without an explicit ownership migration.

### GitHub Pages
In [repository Pages settings](https://github.com/Silly-Cheese/Aequitas/settings/pages), select **GitHub Actions** as the source. The provided workflow builds and tests pull requests and deploys the frontend from `main`. If a deployment ran before Pages was enabled, rerun the workflow. Open [Aequitas](https://silly-cheese.github.io/Aequitas/), sign in with your Firebase account, confirm the judge name and click **Initialize Judicial System**. All fictional starter data is created in one transaction.

GitHub hosts the frontend; the Firebase CLI deploys Functions and rules separately. No Storage service, bucket, API key secret, or service account key is required in GitHub. The Firebase web configuration is a public client identifier, not server authorization.

## Development

```powershell
npm ci
npm ci --prefix functions
npm run dev
npm run check
```

The Vite base is `/Aequitas/`, matching GitHub Pages. The local app runs at `http://localhost:5173/Aequitas/`.

### Emulator setup (recommended for testing)
Create `functions/.env.local` with `OWNER_UID=emulator-owner` and run:
```powershell
npx -y firebase-tools@latest emulators:start --only auth,firestore,functions
```
Create an Auth emulator email/password user with the same UID as OWNER_UID (or set the env value to the generated UID and restart the emulator). In a second terminal, set `$env:VITE_USE_EMULATORS="true"` and run `npm run dev`. Emulator connectors are development-only; production builds cannot enable them.

### Data model
`system/owner` is server-created and never writable from clients. It determines Firestore private read access. `system/config` stores schema version, judge display name, simulated date and case numbering. The other top-level collections store cases, caseDocuments, dockets, participants, courts, notifications, legalCodes, documentTemplates and auditLogs. Case IDs are globally unique numbered records; associated documents reference the case ID. The server controls all writes, validates identity, types and limits, and creates audit entries in the same transactions as mutations. Text records are individually bounded; file uploads are deliberately unsupported.

### Security review
Prototype deny-by-default Firestore rules only allow the owner to read the specified top-level collections. All client writes (including owner writes) to ownership, case status, counters, and any other records are denied; therefore client-side field omission, invalid transition, timestamp, update/creation, privilege escalation, counter replay, and subcollection attacks do not bypass the server APIs. Unauthorized users, including other authenticated users, cannot read the system or call authorized Functions. The Admin SDK bypasses rules intentionally, so each callable validates the configured owner and, for initialized operations, the recorded owner. The owner must review these rules and test emulator access before production use.

# Aequitas — Generation 4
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

## Generation 2 — formal judicial documents

- Document workspace, motion register, per-case electronic files and a searchable template library of 36 structured instruments.
- Document numbers, draft editing, optimistic concurrency, immutable version history, simulated judicial signatures and distinct signing/issuance stages.
- Criminal and civil motions, responses, replies, motion rulings, verdicts, judgments, sentencing orders, warrants, subpoenas, appellate notices, briefs and opinions, clerk filings and chamber memoranda.
- A formal motion is pending only after filing. Issuing a linked ruling atomically resolves the pending motion and records the outcome; withdrawing a pending motion preserves the original filing. Closing a case requires resolving its pending motions and scheduled proceedings.
- Filed/issued text cannot be edited. Permitted corrections use a new, linked amendment with an atomic supersession record. Motion/ruling amendments are not supported; reconsideration is a separate eligible motion.
- Sealing/unsealing is a confidential designation with a reason and retained history; the sole owner can still read all records. It is not encryption or a public access-control workflow.
- Printable, case-captioned court documents (browser Print / Save as PDF), including draft/historical/withdrawn watermarks, simulated signatures and judicial seal. No uploaded files or stored PDFs.
- Eight original fictional legal codes, citations and a searchable in-editor research panel. Full real-world legal authority is deliberately not included.
- The future one-time bootstrap seeds two pending motions alongside the Generation 1 starter cases. No existing Firebase deployment or account setup is needed during development.

## Generation 3 — dynamic litigation and interactive courtroom

- Ten original scenario families across criminal, civil, family, probate and municipal jurisdictions, varied fictional names and persistent counsel profiles. Generate one to three cases at once or let the recurring intake queue create new matters.
- An event queue, manual simulation clock, configurable intake interval and pause/resume controls. When time advances, due events (party appearances/answers, motions, oppositions, replies, proposals, deadline reminders, status reports after written rulings and decisions) are processed in chronological order, up to 24 per call. A pending queue remains durable; use **Process due events** to continue a backlog. No background scheduler or paid AI; unattended real-time progression is intentionally not enabled.
- Automatic formal filings use the Generation 2 templates, numbering, archival versions and motion links. Motion responses are skipped when their motion no longer awaits decision. Closed cases do not receive ordinary simulated filings. The original one-click future bootstrap seeds scenario materials and scheduled events alongside the four starter cases and two initial motions.
- Deadlines can be generated with filings or set manually; automatic filings complete their deadlines, unresolved manual deadlines become overdue on the following simulated day and the judge may complete/waive them with a reason. Cases close only after scheduled proceedings, pending motions and pending proposals are resolved; remaining deadlines are cancelled with an audit trail.
- Case-specific evidence registers and witness lists; add text-only exhibits/witnesses, offer exhibits in court, enter reasons for admission/exclusion/limitation, conduct direct/cross/judicial examinations and record objections. Scripted answers are confined to the pre-existing fictional statement and limitations.
- Persisted bench or eligible criminal/civil jury trial sessions, opening, evidence, testimony, arguments and deliberation stages; recess/reconvene; jury seat and replacement controls; advisory jury recommendation based only on case-record admitted/limited evidence and testimony. The scoring is a game mechanic, not a legal standard. No verdict is automatically issued.
- Sequential append-only transcripts with browser printing, concluding minutes, and docket completion. A completed trial leaves the case under advisement so the judge can draft the actual verdict, judgment or order.
- Simulated settlement and negotiated disposition filings; accept for review, reject or request up to two revised versions. Written explanation and prior proposal version remain in the case record. Acceptance is not automatically a binding settlement, guilty plea, sentence or judgment.
- Six additional formal templates (42 total) and courtroom-specific fictional procedural authority (nine codes total). Counsel names and strategic tendencies recur across cases. No external AI, uploads, real legal authority or Firebase Storage.

## Generation 4 — appellate courts and judicial authority

- Register a notice of appeal from a current issued judgment, verdict, sentencing order or injunction in a trial case. Appeals to the Supreme Court follow the intermediate opinion and mandate. The new case, notice, certificate and immutable record snapshot are created together. The snapshot includes filed/issued records, exhibits and their statuses, docket entries, hearings, transcript entries and the previously certified record on further review. Draft and internal chambers records are excluded. A record over 300 items or 5 MB is rejected in full rather than silently truncated; large-scale record compilation is deferred.
- The reviewing court is assigned by hierarchy. The three-member fictional panel excludes the source judge. Review standards and issues are recorded with the notice. An appeal does not stay enforcement automatically.
- Opening and response briefs are due seven simulated days apart. Draft them manually or generate scripted counsel briefs on demand; with automation enabled, the clock processes due briefs in bounded batches. Scripted briefs rest on the stated issues and do not invent new evidence. The judge records submission/argument minutes and panel votes. Two votes determine the majority; a majority member is assigned authorship. Write, save, sign and issue the majority opinion in the existing instrument editor. Separate panel-member concurrences and dissents are numbered, signed fictional records; dissenting votes require a written dissent before mandate.
- Designate an opinion published or unpublished. Published opinions receive a unique fictional citation and user-authored holding/headnote. Search the precedent register and in-editor research, read the underlying opinion, and record subsequent distinguishing or overruling treatment. Lower courts cannot overrule higher authority. A published opinion cannot be sealed through the general editor.
- Issue a separate formal mandate identifying the exact opinion number after publication designation and any dissent. Affirmance/dismissal transmit the result without replacing the originating decision. Reversal, remand, modification and partial affirmance return the originating case to advisement with the mandate instructions preserved. Further review may return an intermediate case to advisement for a new remand instrument; reopening a full second intermediate appeal cycle on the same docket is not automated. A new eligible issued trial decision may be appealed separately. Post-judgment stay, enforcement, correction and remand order templates require a specific current decision or mandate number. These are written records, not an automatic enforcement engine.
- Judicial office records role-play appointment commissions, service metrics, recusal findings and replacement assignments. A replacement judge signs new instruments; earlier signed but unissued instruments require re-signing after reassignment. Reassignment during appellate briefing/deliberation uses an eligible alternate and clears votes. Appointments do not alter owner access or simulate a real appointment authority.
- 48 formal templates, expanded fictional appellate procedure and ethics rules, and five new owner-readable, server-written collections. No Firebase Storage, real legal materials, or additional user accounts. No deployment or production initialization.

Generation 5 will complete the institutional refinements, integration and final release readiness.

## Deployment policy — defer until Generation 5

**Do not deploy Firebase, enable live hosting, or initialize the production institution until all generations are complete.** The current workflow validates pull requests and pushes, but only publishes GitHub Pages when manually dispatched from main. Keep the incremental branches stacked until the final release; Generation 1's original workflow is not the final release workflow. The steps below are retained for the final one-time deployment.

## First deployment (one time)

### Firebase Console
1. Open [Aequitas Firebase console](https://console.firebase.google.com/project/aequitas-ae21e/overview).
2. Under Authentication > Sign-in method, enable **Email/Password**. Under Users, add your own account with an email/password. Copy that user's **UID**. Do not add other users. The backend independently rejects all UIDs except the one you configure.
3. Under Authentication > Settings > Authorized domains, add `silly-cheese.github.io` (and `localhost` for local development if needed).
4. Create the default Cloud Firestore database using the standard Native-mode database if one does not exist. Use production/locked rules until these rules are deployed.
5. Firebase Cloud Functions deployment requires the Firebase Blaze billing plan. Review billing alerts/budgets in Google Cloud; no paid AI or Storage is needed. The Functions limit scales to at most two instances per function, but billing still depends on usage.

### PowerShell (Windows)
Install Node.js 22 and Git first. Then, after the final Generation 5 release has been merged to main:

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
In [repository Pages settings](https://github.com/Silly-Cheese/Aequitas/settings/pages), select **GitHub Actions** as the source. The provided workflow builds and tests pull requests/pushes. To deploy after Generation 5, open Actions > Verify and deploy GitHub Pages > Run workflow, choose `main`, and confirm. No automatic Pages deployment occurs on merge. Open [Aequitas](https://silly-cheese.github.io/Aequitas/), sign in with your Firebase account, confirm the judge name and click **Initialize Judicial System**. All fictional starter data is created in one transaction.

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

### Generation 2 isolated integration test

The test below is strictly isolated to `demo-aequitas` and rejects missing emulator settings. Never run it against production. It creates a disposable owner and outsider, initializes only the demo database, checks unauthorized access and client write denial, files and issues a linked ruling, tests revisions/sealing, and amends a judgment. Use a clean demo emulator, install Java and Firebase CLI dependencies, and create (or temporarily edit) the ignored `functions/.env.local` with `OWNER_UID=emulator-owner`:

```powershell
npx -y firebase-tools@latest emulators:exec --project demo-aequitas --only auth,firestore,functions "node tests/emulator-paperwork.mjs"
```

Delete the temporary emulator env file after testing. This does not deploy or bootstrap the live Firebase project.

### Generation 3 tests

`npm run check` runs the Generation 1–3 domain regression tests, an in-memory transactional service suite, TypeScript/Vite and Functions checks. The transaction adapter exercises generated case intake, idempotent requests, queue progression, recurring intake, paused automation, deadlines, post-ruling reports, evidence and witness proceedings, jury replacement/return and concluded minutes. It rejects duplicate document creates and reads after writes, but it is **not** a substitute for the real Firebase emulator or security-rule testing.

The standard Firestore composite index in `firestore.indexes.json` supports the due-event query by status and date. The current environment has Java 21; Firebase CLI 16's emulator requires Java 25, so local Firebase emulator verification remains deferred. Nothing is deployed or initialized in production until the final generation.

### Generation 4 tests

The in-memory appellate integration suite verifies record freezing and draft exclusion, duplicate registration, outsider rejection, scheduled briefs, submission, panel voting, opinion prerequisites, separate dissent, publication, mandate transmission, remand and further review, recusal, precedent treatment, and oversized-record rejection. The new stage/dueDate index supports the bounded due-brief query. Firebase emulator and live deployment are still deferred.

### Data model
`system/owner` is server-created and never writable from clients. It determines Firestore private read access. `system/config` stores schema version, judge display name, simulated date and case numbering. The other top-level collections store cases, caseDocuments, dockets, participants, courts, notifications, legalCodes, documentTemplates, documentRevisions, auditLogs, simulationEvents, caseDeadlines, caseOffers, evidence, witnesses, hearings, hearingTranscript, appeals, appealRecordItems, precedents, judicialAppointments and judicialAssignments. Simulation request receipts are server-only. Case IDs are globally unique numbered records; associated documents reference the case ID. The server controls all writes, validates identity, types and limits, and creates audit entries in the same transactions as mutations. Formal records carry a document number, exact template ID, bounded structured sections, state, revision/version, author, case link and optional motion/amendment links. Each mutation preserves an immutable version snapshot in documentRevisions. The server checks version, owner, same-case links, valid jurisdiction and signature before issuance. Each simulation event is transactionally processed once. Hearing IDs equal docket IDs; each transcript entry is numbered per hearing and is append-only. Case material and offer review actions are same-case validated. The courtroom state machine prevents bypassing required steps or altering concluded sessions. Text records are individually bounded; file uploads are deliberately unsupported.

### Security review
Prototype deny-by-default Firestore rules only allow the owner to read the specified top-level collections. All client writes (including owner writes) to ownership, case status, counters, and any other records are denied; therefore client-side field omission, invalid transition, timestamp, update/creation, privilege escalation, counter replay, and subcollection attacks do not bypass the server APIs. Unauthorized users, including other authenticated users, cannot read the system or call authorized Functions. The Admin SDK bypasses rules intentionally, so each callable validates the configured owner and, for initialized operations, the recorded owner. The owner must review these rules and test emulator access before production use.

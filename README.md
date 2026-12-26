# Aequitas — 1.0 (Generation 5)
A private, single-player judicial administration simulator. All cases, people and laws are fictional. This is not a real court system or legal advice.

**Final release:** see [RELEASE.md](RELEASE.md) for the complete one-time setup and deployment checklist.

## What works now
- Owner-only Firebase Email/Password sign-in; no self-registration UI and no role management.
- One-button, transactional institution initialization; repeated initialization returns the existing institution, without duplicating records.
- Four initial fictional cases, four courts, clerk/prosecution/defense personnel, an introductory charter, initial filings, clerk notices and scheduled proceedings.
- Searchable persistent case registry; jurisdiction validation; automatic, transactional case numbering; manual case creation and case-status transitions.
- Case file viewer and permanent clerk records, chambers notes, correspondence and filing records.
- Proceeding scheduling, completion/cancellation and overdue display; no closure while scheduled proceedings remain.
- Simulation clock (advance 1–30 days), clerk inbox, audit register and editable judge display name.
- Responsive judicial chambers UI with no external AI or Firebase Storage.

## Guided document drafting

The document workspace opens in **Guided** mode, with plain-language questions, examples, record references and a required-section checklist. Select the case and document type, then work through each section. Expand “Read linked motion & case record” and the fictional legal research panels while drafting. Where available, insert the actual procedural filing metadata as a starting point; this never writes findings, legal conclusions or decisions for you. Switch to **Full editor** at any time without losing your text. In both modes, save drafts before signing and issuing judicial instruments (or filing other documents). The formal record, version history and server-side validations are unchanged.

**Auto-fill draft:** Available in Guided and Full editor modes. Open Auto-fill to preview suggestions based on actual case and filing metadata, attributed motion relief and charge/claim filings, and the selected simple motion disposition. Select up to three actual fictional code provisions and optionally supply concise answers for any section; these become editable draft paragraphs. Complex decisions, findings, and instructions require the player’s own information. By default, only blank sections are filled; explicitly opt in to replacing individual written sections. Undo restores text that is still unchanged after the last fill. All generation runs locally in the browser; no AI service, new Firebase deployment, or Storage is required. Nothing is saved, signed, filed, or issued automatically.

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
- **Binding verdict direction (fictional rule):** After a direct appeal of a current criminal or municipal verdict results in reversal, modification, remand or partial affirmance, select the exact replacement verdict and affected counts in the Appeal workspace. Draft the mandate with the recorded directive. Issuance enters a new numbered appellate-directed verdict, links and supersedes the earlier verdict, preserves both records and the certified record, closes only the appellate case, and reopens the originating case. A guilty or mixed verdict places the case in Awaiting sentencing; use the prefilled Draft sentencing order action. Closure is blocked until the corresponding sentence has been issued. A not-guilty result authorizes closure review but not sentencing. An already-issued mandate can be implemented through the same panel after explicit confirmation, without modifying its signed text. Independent judgments, competing verdicts, later sentences, stale mandates and outstanding compliance obligations tied to prior sentences require separate review. This mechanic is intentionally fictional, not a description of real criminal appellate law. Deploy updated Functions and GitHub Pages; no database migration or reinitialization is required.
- Judicial office records role-play appointment commissions, service metrics, recusal findings and replacement assignments. A replacement judge signs new instruments; earlier signed but unissued instruments require re-signing after reassignment. Reassignment during appellate briefing/deliberation uses an eligible alternate and clears votes. Appointments do not alter owner access or simulate a real appointment authority.
- 48 formal templates, expanded fictional appellate procedure and ethics rules, and five new owner-readable, server-written collections. No Firebase Storage, real legal materials, or additional user accounts. No deployment or production initialization.

## Generation 5 — release and judicial operations

- Prioritized Judicial Worklist connects pending motions, scheduled/active hearings, deadlines, unsigned instruments, proposals, appellate actions, cases under advisement, private tasks and compliance obligations. Worklist actions open the actual case or record. Organize case files using overview, documents, litigation, appeals, compliance, tasks, history and record packet tabs.
- Private chambers tasks have optional linked case/document, priority, due date, notes, resolution, version checking and an audit trail. They are not filed records. Legacy chambers notes are excluded from newly certified appellate snapshots and case packets.
- Case closure requires a current issued final judgment, concluding order, sentencing order, civil verdict, or eligible acquittal. A remanded matter requires a new concluding instrument that cites the mandate. Pending proceedings, motions or proposals block closure. The server records the exact concluding instrument version and a closure certificate without erasing prior documents. Appellate mandates record a distinct closure certificate; a later mandate reopening the originating case retains its earlier closure history.
- Compliance register tracks obligations under a current issued judgment/order even after case closure. Record parties, due dates, reports, findings, stay, resumption, satisfaction and waiver. Stay/lift/waiver require a matching supporting issued instrument; the register does not itself impose sanctions or create relief. Reviews preserve versions and append-only clerk and audit entries.
- Record packet prints a current case index, proceeding and exhibit registers, closure certificates, optional full filed instruments and transcripts. Sealed records are excluded by default; draft and internal chambers notes are always excluded. Print / Save as PDF is a local browser action, not a Storage upload and not an appellate certification.
- Institutional reporting shows objective filed counts, closure certificates, issued instruments, current caseload, appellate registrations, compliance obligations and audit entries by period. No judgment-outcome scoring. The catalog contains 54 structured templates (including linked-only appellate instruments).
- The production bundle is split into Firebase/React/app chunks. Development emulator mode explicitly uses demo-aequitas. Final CI validates the production build and runs the isolated full-stack emulator suite with JDK 25, never against the live Firebase project.
- One-time UID bootstrap, manual-only GitHub Pages publication and exact PowerShell deployment commands are documented in RELEASE.md. No Storage or additional users. The release PR is cumulative, so merge only final Generation 5 into main.



## Deployment policy — final release

**All five source-code generations are complete. Production deployment remains a separate action for the owner after the final release PR is merged and CI verified.** The current workflow validates pull requests and pushes, but only publishes GitHub Pages when manually dispatched from main. Merge the cumulative Generation 5 release PR directly into main; Generation 1's original workflow is not the final release workflow. The steps below are retained for the final one-time deployment.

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
npx -y firebase-tools@16.0.1 login
npx -y firebase-tools@16.0.1 use aequitas-ae21e
npx -y firebase-tools@16.0.1 deploy --only firestore:rules,firestore:indexes,functions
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
npx -y firebase-tools@16.0.1 emulators:start --project demo-aequitas --only auth,firestore,functions
```
Create an Auth emulator email/password user with the same UID as OWNER_UID (or set the env value to the generated UID and restart the emulator). In a second terminal, set `$env:VITE_USE_EMULATORS="true"` and run `npm run dev`. Emulator connectors are development-only; production builds cannot enable them.

### Generation 2 isolated integration test

The test below is strictly isolated to `demo-aequitas` and rejects missing emulator settings. Never run it against production. It creates a disposable owner and outsider, initializes only the demo database, checks unauthorized access and client write denial, files and issues a linked ruling, tests revisions/sealing, and amends a judgment. Use a clean demo emulator, install Java and Firebase CLI dependencies, and create (or temporarily edit) the ignored `functions/.env.local` with `OWNER_UID=emulator-owner`:

```powershell
npx -y firebase-tools@16.0.1 emulators:exec --project demo-aequitas --only auth,firestore,functions "node tests/emulator-paperwork.mjs"
```

Delete the temporary emulator env file after testing. This does not deploy or bootstrap the live Firebase project.

### Generation 3 tests

`npm run check` runs the Generation 1–3 domain regression tests, an in-memory transactional service suite, TypeScript/Vite and Functions checks. The transaction adapter exercises generated case intake, idempotent requests, queue progression, recurring intake, paused automation, deadlines, post-ruling reports, evidence and witness proceedings, jury replacement/return and concluded minutes. It rejects duplicate document creates and reads after writes, but it is **not** a substitute for the real Firebase emulator or security-rule testing.

The standard Firestore composite index in `firestore.indexes.json` supports the due-event query by status and date. The development environment has Java 21; Firebase CLI 16 requires Java 25. The attempted isolated emulator launch fails before any emulator starts. Release CI is configured to use Java 25, but local emulator results remain unverified. No production system has been deployed or initialized.

### Generation 4 tests

The in-memory appellate integration suite verifies record freezing and draft exclusion, duplicate registration, outsider rejection, scheduled briefs, submission, panel voting, opinion prerequisites, separate dissent, publication, mandate transmission, remand and further review, recusal, precedent treatment, and oversized-record rejection. The new stage/dueDate index supports the bounded due-brief query. Firebase emulator and live deployment are still deferred.

### Generation 5 verification

`npm run check` runs all domain and transaction-adapter regression suites, the TypeScript/Vite production build, and Functions syntax checks. The extended demo integration suite exercises full bootstrap, unauthorized reads and writes, formal ruling, amendment, appeal publication/mandate, compliance, private tasks and case closure. The strict isolated demo project and emulator host checks prevent a fallback to the live project. CI installs JDK 25 and executes this suite before a manual Pages deployment. The in-memory tests do not validate deployed rules.

### Data model
`system/owner` is server-created and never writable from clients. It determines Firestore private read access. `system/config` stores schema version, judge display name, simulated date and case numbering. The other top-level collections store cases, caseDocuments, dockets, participants, courts, notifications, legalCodes, documentTemplates, documentRevisions, auditLogs, simulationEvents, caseDeadlines, caseOffers, evidence, witnesses, hearings, hearingTranscript, appeals, appealRecordItems, precedents, judicialAppointments, judicialAssignments, chambersTasks, complianceItems, complianceReviews and caseClosures. Simulation request receipts are server-only. Case IDs are globally unique numbered records; associated documents reference the case ID. The server controls all writes, validates identity, types and limits, and creates audit entries in the same transactions as mutations. Formal records carry a document number, exact template ID, bounded structured sections, state, revision/version, author, case link and optional motion/amendment links. Each mutation preserves an immutable version snapshot in documentRevisions. The server checks version, owner, same-case links, valid jurisdiction and signature before issuance. Each simulation event is transactionally processed once. Hearing IDs equal docket IDs; each transcript entry is numbered per hearing and is append-only. Case material and offer review actions are same-case validated. The courtroom state machine prevents bypassing required steps or altering concluded sessions. Text records are individually bounded; file uploads are deliberately unsupported.

### Security review
Prototype deny-by-default Firestore rules only allow the owner to read the specified top-level collections. All client writes (including owner writes) to ownership, case status, counters, and any other records are denied; therefore client-side field omission, invalid transition, timestamp, update/creation, privilege escalation, counter replay, and subcollection attacks do not bypass the server APIs. Unauthorized users, including other authenticated users, cannot read the system or call authorized Functions. The Admin SDK bypasses rules intentionally, so each callable validates the configured owner and, for initialized operations, the recorded owner. The owner must review these rules and test emulator access before production use.

### Decisions desk — trial-specific verdicts and sentencing

Open **Case registry → case → Decisions** (or from a concluded trial, review or sentencing proceeding). The workspace displays the actual case allegations, scenario-specific disputed issue, admitted/limited exhibits, other material separately, concluded hearing transcripts, nonbinding jury recommendations and filed instruments. Enter each count or petition separately; confirm any suggested issue against the case record. The decision builder creates an editable formal draft; save, sign and issue it using the normal record workflow.

- Criminal: guilt/acquittal on each count with record references and findings. Municipal: citation-specific determination with a noncustodial fines/restitution/compliance builder. Civil: claim-specific findings, liability and choice of relief. Family: notice, support/arrangement decisions and review. Probate: appointment, inventory, accounting and fiduciary directions. Family and probate have separate signed templates, appeal eligibility and compliance tracking.
- A current issued guilty/mixed verdict enters the sentencing worklist automatically. The sentencing builder uses only guilty counts from the structured verdict; for legacy or appellate-directed free text, manually identify convicted counts against the controlling verdict. Choose count-specific fictional terms, concurrent/consecutive calculation, credit, fine, restitution, considerations and review directions. The calculation does not propose or enforce real-life sentencing ranges. An ordinary sentence must identify its controlling issued verdict, and a case with a conviction must close using its linked sentence. Appellate directions retain their existing stricter mandate-linkage checks.
- Existing records are not rewritten. Older unlinked sentences may need an authorized amendment to explicitly identify the controlling verdict before case closure. Competing current verdicts/sentences require separate review; a second sentence cannot silently replace the first.
- Deploy Functions and manually dispatch the Pages workflow after merging. No Storage, new indexes, bootstrap or data reset are required.

### Appellate review chambers

The Appeals register now exposes the next action, reviewing court, stage and deadline, and opens a dedicated four-part workspace. New notices identify up to five separate issues, their review standards and requested relief. The certified record reader searches the frozen record by text, category or R-number and identifies admitted/limited exhibits. Simulated briefs quote only the certified record; they are fictional counsel arguments, not fresh evidence. Submit on written briefs or record fictional oral argument using player-entered bench questions and counsel positions. Argument minutes become a permanent clerk record.

Record the three judges' votes, then record individual issue findings, reasoning, optional frozen-record citations and precise overall directions. The majority opinion is populated from the saved review. For structured appeals (or older appeals with an opted-in review), the opinion must contain the current recorded analysis and disposition; if the panel votes or review change, refresh the editable draft using **Populate from recorded appeal review**, adding any desired additional prose around the generated passages. Existing free-form legacy appeals remain usable. Follow the publication/separate opinion checklist, configure any binding verdict change authorized by the fictional opinion, and prepare the mandate from the current directions. The existing binding-verdict and immediate guilty-verdict sentencing workflow remains in force. No live data migration, new storage service or repeat bootstrap is required. Deploy the Functions and manually run the Pages workflow after merging.

A reversed sentencing order (as distinct from a criminal verdict) is set aside when a new reversing mandate issues. The original signed sentence remains available as a superseded record, the conviction remains controlling, and the trial court immediately reopens for resentencing. For a previously issued mandate that specifically requires a new sentence, open the originating case’s **Appeals** tab and use **Implement mandate & reopen sentencing**. The action confirms the exact original certified order, conviction, mandate and absence of unresolved sentence obligations. The replacement sentence must reference the same verdict and the resentencing mandate.

### Dismissal rulings

From any active trial case before an issued merits decision, open **Decisions → Dismiss entire case**. Select dismissal with or without prejudice, identify the whole matter and grounds, write reasons and further directions, and prepare the editable Order of dismissal. The formal draft must identify the case and selected outcome in its operative wording before signature and issuance. Review outstanding motions, scheduled proceedings and proposals, then close using the dismissal order. This is a fictional full-case procedural dismissal, not an acquittal or a partial-count dismissal; it does not automatically detect later duplicate case filings. A new competing verdict/sentence or silent amendment cannot override an issued dismissal. The order is appealable; issuing a reversing mandate sets it aside, preserves its text and signature/history and reopens the trial for further proceedings.

For dismissal appeals with a modified, remanded or partial-affirmance opinion, the disposition alone does not determine whether the dismissal is set aside. After issuing the opinion, record a **Dismissal reopening direction** if the opinion directs a new determination; the mandate draft includes the binding direction. For an already-issued mandate, the originating case's **Decisions** and **Appeals** tabs expose **Set aside dismissal & reopen case** when the controlling dismissal is still operative. Confirm the effect against the signed mandate. For criminal and municipal matters with an expressly directed replacement verdict, use **Implement issued mandate · change verdict** instead (or record the binding verdict direction before issuance). A guilty or mixed direction immediately opens sentencing; a reopening direction alone does not enter a verdict. The original signed dismissal and mandate are preserved. No live data migration or bootstrap is necessary.

### Cascading higher appellate mandates

On a Supreme Court appeal, issue the opinion and choose **Hierarchy mandate direction** before preparing the mandate. The workspace identifies the certified intermediate opinion, original trial decision and current trial instruments, then requires explicit confirmation of the effect. Choose a new trial, new determination, reinstatement of the certified original judgment/dismissal/verdict, directed verdict or civil/family/probate determination, resentencing, preservation of the current trial record, or return to the Court of Appeals for reconsideration. No changes to the trial record are made just by drafting the direction: issuance of the signed mandate atomically transmits the result. An intermediate reconsideration returns to the submitted stage with the certified briefs and new voting and opinion workflow; the original court cannot issue a new final determination until this cycle is resolved.

For a previously issued Supreme Court mandate that alters the intermediate opinion, open the original case (even if closed) → **Appeals** or **Decisions** → **Implement higher appellate mandate**. Review the actual signed opinion and mandate, explicitly select only the authorized effect, and confirm the current records. A prior mandate is never interpreted from the words "Reversed" or "Modified" alone.

The implementation preserves signed documents and immutable revisions, creates a linked intermediate transmission and original court clerk receipt, and marks superseded final trial instruments rather than deleting them. A new trial is scheduled at 09:00 on the next simulation day; a directed conviction immediately opens sentencing and a resentencing direction preserves the controlling conviction. A final reinstated or directed merits ruling can be reviewed for closure. Superseded intermediate published opinions are marked overruled or limited. Pending proceedings, competing appeals, unresolved compliance on affected instruments, and stale certified records block the action until reviewed. Interlocutory rulings, evidence and transcripts are preserved; this is not a wholesale record reset. No new Firebase Storage, Firestore rules, indexes, or bootstrap are required. Deploy Functions and manually run the Pages workflow after merging.

### Life imprisonment and capital sentencing

In an active criminal District Court case, issue the guilty or mixed verdict and open **Decisions → Sentencing conference**. The **Custodial sentence** selector for each convicted count offers fixed term, life imprisonment with parole eligibility, life imprisonment without parole, and death penalty. The special options are fictional game dispositions, not recommendations or a determination of real-world legal eligibility. A life or capital sentence requires the player's case-specific fictional authority, findings and explicit confirmation; parole-eligible terms require individual review conditions and capital judgments require capital-case review directions. No execution process is simulated. Municipal cases retain their noncustodial builder.

The calculator does not invent a finite release date for life or capital sentences. It records any separate fixed-term components and preserves all count-specific fines and restitution. The generated editable order identifies the selected sentence type on each convicted count, records the controlling custodial disposition, and uses the usual draft/sign/issue lifecycle. Structured orders are revalidated against the controlling verdict and required findings on signature and issuance, including appellate-directed sentencing; acquitted counts cannot receive a structured sentence. Prior free-form documents remain readable and valid; this is not an automated real-law sentence-eligibility system. A reversed sentence can still reopen for resentencing without changing the conviction. Deploy Functions and manually run the Pages workflow after merging; no new Firestore collections, rules, indexes, or bootstrap are necessary.

### Mandatory capital appellate review

Issuing a signed structured death sentence now atomically registers a separate **urgent Court of Appeals case** on behalf of the convicted party, with a filed notice, an independent panel, an opening brief deadline, three review issues and a certified record containing the exact issued sentence version. Signing alone does not file the appeal, and the life imprisonment options do not automatically file appeals. If a conflicting appeal, active hearing or oversized record stops certification, the capital sentence stays signed rather than being issued without review.

The newly issued judgment opens its appellate workspace immediately. The trial case's **Decisions** and **Appeals** tabs show the mandatory review and its status. Previously issued structured capital judgments (including already closed cases) without an appeal can be repaired from **Appeals → Mandatory capital reviews awaiting registration → Register missing review**, or the trial case's **Register missing mandatory appeal** action. The repair preserves the original judgment, signature and closure history; repeated requests return the existing appeal rather than creating duplicates. The initial mandate must be issued before a current capital trial matter can be closed or its capital sentence amended. An appellate reversal still reopens sentencing. Eligibility and the court hierarchy are fictional; no execution workflow is simulated. No database migration, new rules, indexes, Storage or bootstrap is needed.

## Case packet import (TXT / CSV / plain narrative)

Open **Case registry → Import case → Choose file**, or drag a CSV/TXT file onto the upload area. Structured files automatically open the record preview; no manual paste or format selection is required. The optional packet editor remains available for pasted text and plain narratives. UTF-8, UTF-16 BOM spreadsheet exports, Windows-1252, comma/semicolon/tab delimiters and reordered headers are supported. The importer offers downloadable TXT/CSV starter packets containing a sample family matter and a **Copy ChatGPT prompt** button that includes the complete schema and supported formal filing templates. Review the parsed case and every record before registering it. The owner-only callable validates the packet again and files everything in one Firestore transaction. The case is assigned its own number, and formal filings receive numbered immutable revisions. An exact repeat of the same packet opens the previously imported case; it does not create another one.

### Structured packets

TXT accepts the optional `AEQUITAS CASE PACKET 1` header, one `[case]` first, and repeatable sections. Use case-sensitive field names as shown in the templates. Write `field: value`, and indent multiline continuation lines with two spaces. CSV uses the same field names in a header, one `record=case` first, then one row per related item; blank irrelevant cells, quote commas/newlines, and double embedded quotes. Each packet imports one case, up to 60 related items, with at most 300,000 input characters.

| Section / record | Fields |
| --- | --- |
| case | type, title, partyA, partyB, summary; optional priority (Standard/Priority/Urgent), courtId (inferred from type) |
| issue | title, description (up to ten alleged counts, claims, citations or petitions; prefilled as undecided items in Decisions) |
| filing | template (catalog ID), side (partyA/partyB), required s1…sN fields; optional title, key, related (motion key for a response/reply) |
| motion | Same as filing; defaults to motion-general, requires the template's sections |
| evidence | title, description, source, side; optional challenge |
| witness | name, role, statement, limitation, side |
| hearing | title, kind (Conference, Motion hearing, Arraignment, Evidentiary hearing, Trial, Sentencing, Review), date (YYYY-MM-DD), time (24-hour HH:MM) |
| deadline | title, date (YYYY-MM-DD), side |
| record | title, body, optional side (defaults to Court) |

Side is `partyA`, `partyB`, or `Court` for supporting material; formal filings must identify a party. The file-first importer keeps future schedule dates unchanged. If the earliest hearing/deadline precedes the current game date, the preview shifts **all scheduled hearings and deadlines** forward by the same number of days so the earliest falls on the current date. Confirming accepts that adjustment; the original dates and a clerk certificate are preserved. The actual filing narratives are never rewritten. If the game date changes after preview, review again before filing. Case types are Criminal, Civil, Family, Probate and Municipal. Appeal registration, judicial orders/verdicts, sentence issuance, admissions/exclusions, witness testimony, and judicial signatures remain in their existing controlled workflows. Plea/settlement proposals and post-judgment compliance reports also remain in their respective workflows. All imported exhibits are disclosed, witnesses listed, motions pending, and proceedings scheduled. Imported cases do not receive the generic initial generated response/motion/offer events; explicitly imported deadlines enter the normal automation queue. Later normal judicial activity and other simulation cases are unaffected.

Plain narrative mode accepts ordinary text and guided case details; it saves the supplied text as supporting filing record(s), not automatically interpreted allegations, witnesses or motions. To separate a complex narrative into structured records without manually entering them, copy the ChatGPT prompt and ask it to produce the structured packet.

Files are read in the browser; only the validated content is transmitted to the existing callable and stored as records in Firestore. The server-only receipt collection `caseImportReceipts` stores the packet digest as its ID and the assigned case ID for duplicate prevention. No Firebase Storage, database migration, new rules or bootstrap are required.

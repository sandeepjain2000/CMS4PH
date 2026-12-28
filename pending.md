# Pending features and functionality

Competition Management System (CMS) for PlacementHub  
Written: 14 December 2026  
Production: https://competition-management-ten.vercel.app  
Code: https://github.com/sandeepjain2000/CMS4PH

This note covers **product work that is not finished**. Integrations flags on Admin → Integrations can be ticked without the underlying product existing. Those flags are called out as **simulated** below.

---

## Owner's to-do list (read this first)

Set on 28 Dec 2026. Whenever the owner asks "what is pending", list **all** of these, grouped by due date, including the ones not due yet. Remove an item only when the owner says it is done.

**Highest priority: tomorrow (Tue 29 Dec)**
1. **Event joining (mapping students to events). Design decided 28 Dec evening; to be confirmed and built tomorrow.** The system is not fully usable without it. Assumption that simplifies it: only a few events run at the same time, at most about two.
   - **Students choose their events themselves** with check boxes when they register. Only events whose registration period is still open are shown; past events are hidden. If only one event is open, the student cannot save without ticking it.
   - **Mistakes are corrected by the organiser or the faculty**, not by the student: the student writes an email and it is fixed from the back end. Mostly un-assigning, since the bulk of the mapping is already done by the students.
   - **A mapping screen** (student, college, events), for the organiser (all colleges, filters and sorts, can filter to one college) and for faculty (their own college only). One row per student with the (at most two) open events as check boxes in the same row. **A row is never deleted, and a row cannot be saved with no event ticked.** A change made by the organiser or faculty emails the student. The organiser can do the faculty's work by signing in as the faculty member (built, see below).
   - **Withdrawal** by the student is left for later.
   - **Still to settle tomorrow:** how an event gets a registration period (open and close dates); where students who are already registered (imported by CSV, or the existing ones) tick their events; what a ticked event means for a team event (teams formed afterwards) and for an individual event (a one-person team is made); whether the seat count is enforced; what "college contacts" may do (a college contact has no login, only an email; did you mean faculty?).
   - (Registering through a college link currently creates the account only.)
2. **Microsoft 365 subscription alert (owner's action).** Set an alert so a Microsoft billing or renewal email is never missed. If the subscription lapses, Teams meeting creation fails again (error 9037) and recordings may be lost. Very important.

**Next 1 or 2 days (by Wed 30 Dec)**
3. **Upload the real college list** on System > Colleges (college name, email, optional contact person). The three existing colleges have no contact email yet. Students typed in with names that are not in the list ("VIT Pune", "VIIT PUNE") are not counted under any college until a college with exactly that name exists, or the students are corrected.
4. **Real faculty accounts** through Users and passwords > Import from CSV. Faculty cannot see student emails or the export until the organiser verifies their college on the Users page.
5. **Real email test.** Put one of the owner's own addresses as a test college's contact email, press the mail icon, and look at the link email in a real inbox. Then register as a student with a Gmail address through that link and confirm the email, to see the whole flow and the confirmation email for real. (Tests so far used addresses that cannot receive mail.)
6. **Teams guest-start test.** Join the throwaway Teams meeting from a private browser window to confirm a guest can start it. Afterwards ask the assistant to delete that meeting (its id is in `%TEMP%\joinmeeting.id` on the owner's PC; if the file is gone, the join link was shared in chat).

**Within about 1 week (by Mon 4 Jan)**
7. **Hide the demo accounts** on the sign-in page (System settings) before real students or colleges use the system. Open question: also disable the demo accounts then? Not decided.

**In 1 to 2 weeks (by Mon 11 Jan)**
8. **Teams recording copy to S3** is untested; it is proven after the first real recorded session (use "Fetch recording" on Sessions, or the daily job). Neither urgent nor important.
9. **Replace the current captcha.** Think about it after 2 weeks. The simple "what is 4 + 7" sum stops basic scripts only; Cloudflare Turnstile is the likely substitute (one file to change: `src/lib/captcha.ts`).

**In about 3 weeks (by Mon 18 Jan)**
10. **The 5-minute reminder timer** (slots get finalised around then). Options: AWS scheduler (EventBridge) when the app runs on AWS, Power Automate (needs a licence with the HTTP action), calendar-invite alarms as an extra. Until then the daily job sends one reminder about 36 hours ahead. Details above in "Colleges as records, the link email text, and session reminders".
11. **Judge scoring diagram:** check `diagrams/sequence/22-judge-scores-team.puml` against how judges really score.
12. **PlacementHub S3 key:** PlacementHub's own `campus-placement/.env.vercel.production` still shows the dead key (`…5LT6`). Check that PlacementHub production is not using it.
13. **Privacy policy:** it is deliberately basic. Have someone responsible read it before use outside a pilot.

**No date yet**
14. **Move to AWS.** The owner says it will be easy. Still needed from the owner when the move starts: where it runs (Amplify, ECS or Fargate, EC2 or Lambda) and the date. This decides the timer and how emails sent after a page responds are handled (a Lambda setup can cut them off).
15. **Open question:** when a wrong email is replaced, the old record can never be switched back on. Confirm this is wanted.

**Decided, nothing to do:** "student nominations" means the existing user CSV import (it stays alongside the college links). The AI feature and the PlacementHub APIs are dropped or out of scope (see below).

---

## Status update, 14 December 2026 (deployed to production)

**Done and checked on production**

- **Priority 1, Microsoft Teams.** Meetings now use the Online Meetings API (`POST /users/{organiser object id}/onlineMeetings`), matching the tenant's permissions (OnlineMeetings.ReadWrite.All, OnlineMeetingRecording.Read.All, application access policy). The old calendar route could never work: the app has no Calendars.ReadWrite. Real `MS_*` values are on Vercel, plus the new `MS_ORGANIZER_ID`. Meetings skip the lobby, let everyone present and record automatically. The team and judge get the join link by email with an `.ics` file. Admin → Integrations has **Test Microsoft Teams connection**: it creates and deletes a test meeting and explains failures in plain words. Failed creates go to the Audit log. Verified on production: the connection test passed, and a real meeting was created for slot `sl-2211` (e1, Quantum Ledger, 22 Dec) and emailed.
- **Automatic recordings.** The daily cron, and a **Fetch recording** button on Sessions, copy the Teams recording into S3 (`competitions/<event>/recordings/`). The page then links it through `/api/files`. This is not yet tested with a real recording; the first one will exist after the 22 Dec session. It also needs working AWS keys (see below).
- **Priority 7, Faculty: My college.** Students of the college across events, their teams and topic status, the session schedule across events, and a CSV export. Organisers and admins verify a faculty member's college on Users and passwords; until then, student emails and the export stay hidden.
- **Priority 8, Sponsor home** (`/sponsor`). Sponsored events, prizes, team and college counts, and the winners once results are disclosed. The event form now has **Sponsor accounts** and **Judges** pickers, so these links no longer need the seed script.
- **Priority 9, Judge reminders.** Emails go out when booking opens, when a team is given the judge's slot (with the judge's full schedule), when the finals start, and as a daily reminder (08:00 IST, Vercel cron, `CRON_SECRET`) for sessions in the next 36 hours, each slot once. The team gets the session time and the reminder as well.
- **Notifications gap.** Q&A replies, topic approved or "needs a change", and results disclosed now email everyone involved (one email per person, so addresses are never shared) and add inbox notices.
- Also fixed: `/api/files` now redirects to a 10-minute S3 link. Before, any file over 4.5 MB failed on Vercel. Judges can only book slots in their own events while booking is open (this was only checked in the page before).

- **File storage fixed (14 Dec, later).** The old S3 settings pointed at a bucket that does not exist, and their key (`…5LT6`) was deleted, so no CMS upload had ever worked. CMS now uses the PlacementHub production bucket `placementhub-prod-ap-south-1-947927348471-ap-south-1-an` (ap-south-1) with the `placementhub-app` IAM key, on Vercel (all environments) and in `.env.local`. Checked on production: signed upload, download through `/api/files`, a 17 MB multipart copy (the recording path) and delete. PlacementHub's own `campus-placement/.env.vercel.production` still shows the dead key; check that PlacementHub production is not using it.

**Teams meeting creation fails with `InternalServerError 9037` (22 Dec evening)**

**RESOLVED 22 Dec, 6:09 pm.** The Microsoft 365 Business Basic subscription (bought 13 Dec) had been **disabled**, so the organiser `organizer@PlacementHub.onmicrosoft.com` showed Unlicensed and Teams refused every create. After the subscription was reactivated, `.\scripts\fix-organiser.ps1 -Policy -Watch` confirmed the licence, re-granted the access policy, and meetings were created again about 5 minutes later. Full app test: 12 of 12 steps passed (`npm run test:meeting`). Real meetings were then created for the Wed 23 Dec slots `sl-2311`, `sl-2312`, `sl-2313`; their team and judge were emailed. Keep the subscription active: if it lapses again, creates fail with 9037 and `npm run test:meeting -- --graph-only` shows it in a minute. Recordings of sessions held while unlicensed may not exist.

Details of the investigation:

Found with the guided runner (`npm run test:meeting` in `app/`, options in the file header of `scripts/meeting-runner.mjs`). Sign-in works, existing meetings can be read, but every create call is refused by Microsoft with a 500, whatever the body (plain, empty, with or without our settings, `createOrGet`, beta endpoint). The same call created real meetings a few hours earlier. So the cause is on the Microsoft side: a transient fault, a changed or still-provisioning Teams licence for `organizer@placementhub.onmicrosoft.com`, or the application access policy not applying. To find out: `npm run test:meeting -- --graph-only --watch 60` retries every minute and says when it recovers; check the licence in the Microsoft 365 admin centre; in Teams PowerShell run `Get-CsApplicationAccessPolicy -Identity PlacementHubMeetingPolicy` and, if needed, `Grant-CsApplicationAccessPolicy -PolicyName PlacementHubMeetingPolicy -Identity 13056461-50f4-4e11-a061-07d80494901a`. The app now retries a 5xx up to three times and shows a plain-language message.

**Proxy sign-in: the organiser signs in as a faculty member (28 Dec, live)**

- **What it does:** The organiser or super admin (permission `users.proxy`) presses **Sign in as** next to an active faculty member and lands on that faculty member's "My college" page, with the faculty member's own menu and nothing else. A yellow banner on every screen says whose account it is and who is behind it, with **Return to my account**. Lasts 2 hours.
- **Where the buttons are:** the Users page (faculty rows); an icon on each college row in System > Colleges (one faculty account: signs in directly; several: opens the college page to choose); the new "Faculty of this college" card on the college page. So the organiser never has to search for the college.
- **Safeguards:** only active faculty accounts can be opened (not invited or disabled ones, not other roles); never while already on behalf; the faculty member's password and name cannot be changed while on behalf; the proxy cookie is signed and tied to that faculty member, and stops working if the organiser's own sessions are reset; signing out ends everything.
- **Audit:** "Started proxy sign-in" and "Ended proxy sign-in" under the organiser's name, and actions recorded through the main audit routine carry "(on behalf, by <organiser>)". A few older actions that write the trail directly (for example forum posts by faculty) do not carry that note; they still fall between the start and end entries.
- **Checked:** `npm run test:proxy` (browser test on production, 32 checks; it restores the one thing it changes) and `npm run test:permissions`.

**Colleges as records, the link email text, and session reminders (28 Dec)**

- **Colleges screen is now a table of records** (System > Colleges): search, Active / Disabled / All tabs, and per row icons: View, Edit, Email the unique link. **Add college** and **Upload CSV** buttons sit at the top. A row opens a page with all the details, the link controls (copy, email, switch off/on, extend, new link), the student count and "Email the student list", the record's history, and Disable / Enable.
- **Email is the identity of a record and cannot be changed.** College name and contact person can be edited (a rename moves the college's students and faculty to the new name). A record from before this rule that has no email can be given one once.
- **Wrong email:** "Replace the email" makes a new record (same details, new link, address verification carried over) and **disables** the old one. Disabled records are kept, never deleted, but their link stops working, they get no emails and they cannot be edited. A replaced record cannot be enabled again; one disabled by hand can, if no active college has the same name or email.
- **CSV upload:** a row is ignored without any error when its email or its college name is already in the list (the email also counts if that record is disabled, so a wrong email from an old list does not come back). So a longer list that repeats earlier rows adds only the new ones. An optional `contact person` column is read. A new college with a bad email, or a row without a name, is reported.
- **Email text for the link:** System settings > "Email to colleges: registration link" has a ready-made default draft (subject and message with {college}, {link} and {valid_until}), a live preview and "Restore the default text". The email has a button "This is your unique link". A text without {link}, or with an unknown {word}, is refused.
- **Forms keep what you typed after an error** (new college, edit, replace email, link text, reminder times, copy address). Before, a validation error cleared the box.
- **Session reminders (organiser: menu > Session reminders):** up to 5 times before a session (for example 1 day, 4 hours, 30 minutes), email only. The judge of every booked slot is reminded; once a team is assigned its members are reminded too (a team given the slot later gets its own). One reminder per person each time; one that is more than an hour late (a slot booked late) is skipped. Page lists the next 10 sessions with their reminder times. Checked: `npm run test:reminders` (30 checks, fake clock, no email sent).
- **Open: the 5-minute timer.** Vercel's Hobby plan only allows a job once a day (a deploy with a 5-minute schedule was refused), so exact times like "30 minutes before" need an outside timer. The GitHub Actions version is parked, inactive, at `app/scripts/reminders-timer.github-workflow.yml` (every 5 minutes, calls `/api/cron/reminders?precise=1`). **Decided 28 Dec: not needed for about 3 weeks, until slots are finalised; the timer will be set up on AWS later (for example EventBridge Scheduler), not on Vercel.** Until then the daily job sends the old single reminder about 36 hours ahead, and the reminders page says the timer is not running. GitHub may start a run a few minutes late. Alternative: upgrade Vercel to Pro and set the schedule to `*/5 * * * *`.
- **Checked:** `npm run test:registration` (browser test on production, 100+ checks including the college list, edit, replace, disable, upload rules and the email text).

**Accounts, sign-in protection, archive and dashboard (28 Dec, live on production)**

Scope was set by the owner on 24 Dec after the SaaS gap review: one organisation, no sign-up, email only, no 2FA, not a financial or mission-critical system, multi-tenancy is future scope.

- **CSV import (organiser and super admin, Users and passwords > Import from CSV).** Columns `name, email, role, college` (sponsors: company in the college column). Up to 300 people at a time. Bad rows are skipped with the row number and the reason (duplicate email, unknown role, no college for a student or faculty member, invalid email) and the good rows still go through. Each new account is **Invited**, has no password, gets a participant ID, and (if the box is ticked) an email with a one-time link valid for 7 days. **Send invitation** on the Users page sends it again.
- **Forgot password** (`/forgot-password`): username or email, then an emailed one-time link valid for 1 hour (at most 3 an hour per account). The answer is the same whether or not the account exists. Using the link signs the person out everywhere, lifts any lock and sends the usual "password changed" email. Only a hash of the link is stored.
- **Small sum on sign-in and forgot password** ("what is 4 + 7?"), signed by the server, no outside service or keys. It stops simple scripts, not determined bots. Cloudflare Turnstile can replace it later by swapping `src/lib/captcha.ts`.
- **Lockout:** 5 wrong passwords in a row lock the account for 15 minutes, even for the right password. A password reset (link or by an administrator) lifts it. Shown on the Users page and recorded in the audit trail. A stranger can lock someone out for 15 minutes; accepted for this kind of system.
- **Privacy policy** (`/privacy`, linked from the sign-in page and the menu): short and general. Have it read by someone responsible before use outside a pilot.
- **Archive events:** a draft, closed or disclosed event can be archived (event page > Archive). It leaves every list and only the organiser can open it, with a Restore button. Archived tab on Events. Live events cannot be archived.
- **Soft delete with undo:** deleting a stage or removing a venue only marks it. The event page shows **Deleted stages** and the Venues page **Removed venues**, each with Restore. A stage returns to its old place and the later stages move down.
- **Organiser dashboard** (Home, organiser only): live, draft and finished events, students and colleges, teams, judges, sessions in the next 7 days, certificates, a "needs your attention" list (forum posts, sessions without a Teams link, topics waiting, unverified faculty, invited accounts) and the latest activity. The stale "Coming next" text on Home is removed.
- **Custom pages:** 404, error and "something went wrong" pages; a signed-out visit with an old session cookie gets "Your session ended" on the sign-in page. **My profile** lets anyone correct their own name.
- **Not built, by decision:** sign-up, 2FA, notification preferences, multi-tenancy, billing.
- **Checked:** `npm run test:accounts` (browser test on production, 50 checks; makes its own test accounts and event and removes them), `npm run test:permissions`. Migration 0007.
- **Incident:** for about 10 minutes after the first deploy the organiser's Home page showed the error page, because the dashboard's activity query used a wrong column name (`at` instead of `created_at`). Fixed and redeployed; other roles were not affected.
- **Still open:** the real forgot-password email and invitation email were not sent in tests (they use a made-up address that cannot receive mail); the link pages were tested with links put in the database directly.

**Student registration through a college link (28 Dec, live on production)**

Decided with the owner on 28 Dec. Supersedes "no sign-up": students register themselves, but only through their own college's secret link.

- **Colleges screen** (System > Colleges). Upload a CSV with `college name, email` (one contact email per college). A name that already exists gets its email updated (capitals do not matter); a new name is added with its own link. Bad rows are skipped with the reason. Each college row shows: contact email (editable), link status, expiry, a copy box, when the link and the student list were last emailed, student counts (total, through the link, waiting to confirm), and the actions Email link, Email student list, Switch off/on, Extend 30 days, New link. **Send all links** mails every college with an email and an active link, after a confirmation tick.
- **The link** is `/join/<secret code>`, valid 30 days, can be switched off, extended, or replaced (the old one stops at once; students already registered are not affected). The college name comes from the link, the student cannot change it.
- **Registration page:** name, email, password twice, the small sum, and a tick for the privacy policy. Any email address works (Gmail is fine; no domain check, as decided). The account is created as a student of that college but **unconfirmed**: it cannot sign in until the student presses the button on the emailed link (valid 2 days; the link page only shows a button, so mail scanners that open links cannot confirm it). Registering again with the same address gives the same neutral answer; an unconfirmed student gets a fresh link; an existing account is left untouched. Forgot password also re-sends the confirmation link to an unconfirmed student. At most 40 registrations an hour per college link.
- **No organiser approval** (decided). **Registering does not join an event** (decided; event joining is the next round).
- **Emails to a college** go to its one contact email, copied to the **copy address**, which the organiser keeps in System settings (default `support@placementhub.online`; also editable on the Colleges screen). Two emails: the registration link, and the **student list** (CSV: participant ID, name, email, email status, registered through the link, date, events). The college checks the list and tells the organiser about anyone who does not belong. Both are written to the audit trail with the copy address. Mail to addresses ending `.invalid` is never sent (used by tests).
- **The college's own screen:** faculty see **My college** as before, now with each student's email status ("Email not confirmed yet"), whether they registered through the college link, and the same CSV export with an Email status column. As before, student emails and the export stay hidden until the organiser has verified the faculty member's college.
- **Dashboard:** "needs attention" also lists students who registered more than 2 days ago and never confirmed. Users page shows an "Email not confirmed" badge.
- **Checked:** `npm run test:registration` (browser test on production, 62 checks; makes a test college and test students and removes them; the two real emails went to the owner's own alias with the copy address set to another of his aliases during the run, then restored). Migration 0008 (adds 'unverified' status, 'verify' link type, college link columns; every existing college got a link).
- **Not built yet:** joining an event after registering (next round), self-service change of email, reminder email to students who never confirmed.
- **Heads up:** the three existing colleges each got a link but no contact email yet; upload the list to fill them in. Student accounts that were typed in with a college name not in the Colleges list (for example "VIT Pune") are not counted under any college row until that college is added with exactly that name.

**Audit trail, Teams and members, and organiser = super admin (24 Dec, live on production)**

- **Audit trail** (System > Audit trail, `/admin/audit`): filters for dates (IST), who, action, event and free text; sort by any column; 50 per page; **Download CSV** of the filtered rows (downloading is itself recorded). Replaces the old list of the latest 120 entries. Entries cannot be edited or deleted from the app.
- **What is now recorded** (new): sign-ins, wrong-password attempts on real accounts (at most 20 an hour per account; unknown usernames are not recorded, so strangers cannot fill the trail), sign-outs, judging (evaluation drafts and submissions, judge assignments, finals started), booking window and slot booking and release, a team given to a slot, recording links, prizes, payout details (not the number), surveys, venues, ticket status, colleges, integration settings, and audit exports. Already recorded before: event, stage and status changes, teams, topics, submissions, accounts and passwords, certificates, Teams meetings, emails.
- **Teams and members** (main menu, `/reports/teams`): one row per team, or one row per member, across all events, with event, team, topic, certificate and account statuses, lead, members and submission progress. Filters: search (team, member, email, ID, college, topic), event, event status, team status, topic status, college, and for members role and certificate. Sort by any column, 50 per page, **Download CSV**. Read-only.
- **Organiser and super admin:** both open both screens, through the permissions `audit.view` and `reports.view`. The organiser holds every permission; the super admin holds a subset, and nothing exists for the super admin that the organiser lacks. `npm run test:permissions` checks that rule, so it keeps holding when the two are separated later. The super admin still has no event work or forum, as before; giving the super admin exactly the organiser's powers is a one-line change in `src/lib/permissions.ts`.
- **Checked:** `npm run test:audit-reports` (browser test on production, 51 checks, every count compared with the database) and `npm run test:permissions`.
- **Incident:** for about ten minutes on 24 Dec a wrong password on a real account returned an error page instead of the normal message (a mistake in my first version of the sign-in recording). Fixed and checked; correct passwords were never affected.

**Teams link for the team (24 Dec, live on production)**

- **Automatic link:** the Teams meeting is created the moment the organiser gives a team a judge's booked slot (Assign), not when someone presses a button. The team and the judge get the link by email (with a calendar file) and an inbox notice. If Microsoft is unavailable at that moment, the slot is saved anyway and the link is retried by the daily job (08:00 IST) or by the **Create Teams meeting** button.
- **Team swapped:** giving the slot to another team deletes the first team's meeting at Microsoft and makes a new one, so the first team's link stops working.
- **Where the team finds it:** a participant now has a **Sessions** tab showing only their own team's sessions: time, judge and a **Join Teams meeting** button. Other teams' slots and the judges' bookings are hidden. Emails and inbox notices open this page.
- **Checked:** `scripts/session-link-e2e.mjs` (browser test on production, 17 checks; cleans up after itself).
- **Guest start policy: set (24 Dec 2026).** `AllowAnonymousUsersToStartMeeting` is now `True` on the organiser's policy "PlacementHub Organizer Recording" (checked in Teams PowerShell). Before this, a judge or student who was not signed in waited in the lobby ("Someone will let you in when the meeting starts"). To be confirmed by a real join in an InPrivate window once Microsoft has applied the change (minutes to a few hours).

**Certificates (built 23 Dec, live on production)**

- **Organiser:** event > **Certificates** tab, one college at a time. Pick a **zip** (opened in the browser) or several files. Each file is checked first and shown as Ready or Not uploaded with the reason; then **Upload**. A **Replace/Upload** button on each participant's row handles one person (needed for a participant with no last name).
- **File names:** `First_Last.pdf`, or `First_Last_PH00042.pdf` when two participants share a name. First and last word of the name only (middle names dropped), underscore-separated, any case; PDF, PNG or JPG, at most 4 MB each. A name that matches nobody in that college, or two people, is refused with the reason.
- **Participant ID:** `PH00001`, `PH00002` ... generated by a database trigger for every participant, past and new (migration 0005). Shown in the header, on the participant's home page, in Users and passwords, on the faculty college page and in its CSV, and on the certificates roster.
- **Overwrite rules:** the same participant again replaces their certificate (new file stored, then the old one deleted). Participants who are not in the second upload keep theirs. A participant with no certificate yet is simply added. The identical file again changes nothing and sends no email.
- **Participant:** gets an email and an inbox notice ("ready", or "updated" on replacement), sees a 480-pixel preview, and can **Download** (saved as `First_Last.pdf`) or open it. Nobody else can open it: the file link checks the owner, and certificates are blocked from the general file link.
- **Checked:** `npm run test:names` (34 rules) and `npm run test:certificates` (browser test, 32 checks, against production; cleans up after itself). The test needs `npm install --no-save playwright-core pdf-lib`.
- **Limits, by design:** 4 MB per certificate, because one Vercel request carries at most 4.5 MB (a zip is opened in the browser and sent file by file, so the zip itself can be large). S3 CORS is now in place, so the 4 MB limit could be lifted by moving certificate uploads direct-to-S3 if bigger certificates are ever needed. Faculty and sponsors do not see certificates yet. There is no delete button: a wrong certificate is fixed by uploading the right one for that participant.

**Needs you**

- **S3 CORS: done (23 Dec).** The rule was added from AWS CloudShell. The bucket now answers the CMS site and refuses other websites. Checked: a 12 MB file uploaded from the signed-in browser straight to S3 (status 200, no errors), so submission files up to 25 MB now work. `.\scripts\set-s3-cors.ps1 -CheckOnly` repeats the check; the same script (`-Prompt`) can re-apply the rule with an admin key.
- **Deploys stay manual by choice** (decided 14 Dec): GitHub is not linked to Vercel. Deploy with `npx vercel --prod --global-config .vercel-cli` from `app/`; pushing to GitHub is only for the code history.
- **Out of scope (decided 23 Dec):** everything that needs PlacementHub's own APIs: Priorities 2 to 5 (single sign-on, student profile, deep links from PlacementHub, pushing results back). The CMS keeps its own sign-in. Not planned, not pending.
- **Priority 6 (AI): dropped (decided 23 Dec).** No feature needs it. Nothing is pending for AI.
- **Decisions, not built:** mail on Preview deployments (Preview uses the same database, so it would email real accounts; the ZeptoMail values are write-only on Vercel and would need re-entering), and the organiser/admin permission split (only matters once the platform owner is a different organisation). Certificates are now built (see above).
- **Recordings:** proven end to end only after the first recorded session. The daily job at 08:00 IST copies recordings of finished sessions, or use **Fetch recording** on Sessions.

---

## Already live (so it is not pending)

Use this as the baseline. Do not rebuild these unless a gap appears in testing.

- Sign-in with local accounts, password change, demo accounts, user admin (reset, disable, enable)
- Events, stages, publish, status history, closure
- Teams, topic approval, submissions with real AWS S3 files (same PlacementHub production bucket, keys under `competitions/`)
- Event Q&A, judging, results (disclose in-app), session booking, messages, announcements
- Venues, prizes, surveys
- Discussion forum (moderation), inbox, colleges list, audit log
- ZeptoMail for transactional mail (configured on Vercel production)
- File storage: `AWS_REGION`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `S3_BUCKET_NAME` on Vercel (Production, Preview, Development) and in local `.env.local`

Do **not** confuse Neon’s `COMPETITION_AWS_*` variables with document S3. CMS file uploads use the PlacementHub names `AWS_*` and `S3_BUCKET_NAME`.

---

## Priority 1 — Microsoft Teams (code exists; production credentials incomplete)

**User-facing behaviour today**

- Event stages can be set to live on Microsoft Teams.
- Organiser opens a booking window; judges book slots; organiser assigns a team; **Create Teams meeting** calls Microsoft Graph.
- Join link is stored on the slot. Calendar invite goes to attendees when Graph succeeds.
- After a past session, the organiser can **paste a recording URL**. Nothing is fetched from Teams automatically.

**What is missing**

1. **Real Entra / Graph secrets on Vercel.**  
   Variables exist: `MS_TENANT_ID`, `MS_CLIENT_ID`, `MS_CLIENT_SECRET`, `MS_ORGANIZER_USER`. They were created as placeholders. `MS_CLIENT_SECRET` must be the real app secret. Until Graph returns a token, Integrations shows “Waiting for client secret” (or equivalent) and meeting create fails or is skipped.

2. **Local config.**  
   Code also reads `app/ms-teams.config.json` (gitignored). Production uses Vercel env, not that file.

3. **Automatic recordings.**  
   Graph can list online-meeting recordings / drive items for the organiser mailbox. That is not implemented. Today: `recordingUrl` is a text field on `session_slots`.

4. **Failure UX.**  
   Token errors are logged server-side. Organisers need a clear in-app message if Graph is configured but the secret is wrong, or if the app lacks Calendar.ReadWrite / OnlineMeetings.

**Where to look**

- `app/src/lib/graph.ts` — token + calendar event with `isOnlineMeeting`
- `app/src/app/(app)/events/[id]/sessions/page.tsx` — booking UI, join link, recording paste
- `app/src/app/(app)/events/compete-actions.ts` — `createTeamsMeeting` after team assignment
- Admin → Integrations — live connection status

**How to finish**

- Paste the real `MS_*` values in the Vercel dashboard (or CLI). Redeploy so serverless functions pick them up.
- Create a Teams meeting on a test event and confirm join URL + calendar invite.
- Later: poll Graph for recordings after `endsAt` and write `recordingUrl` (and optionally store the file under `competitions/` on S3).

---

## Priority 2 — PlacementHub single sign-on

**Flag:** `ph_sso` (default in settings: on). **Simulated.** Ticking it does not change sign-in.

**Today**

- CMS has its own users table and `cms_session` cookie.
- Roles: organiser, participant, faculty, judge, sponsor, admin.
- No OAuth / OIDC / SAML against PlacementHub.

**What “done” should mean**

- A PlacementHub-authenticated student (and later faculty/judge if PH has those identities) lands in CMS with the matching role and college.
- First visit creates or links a CMS user; later visits reuse the same account.
- Local password sign-in remains for demo / organiser / accounts that are not in PH (or is limited to admin).
- Logout and session expiry stay consistent with PH policy.

**Open product questions**

- Which PlacementHub identity API or cookie is authoritative?
- How judges and sponsors who are not PH students sign in
- Whether CMS admin stays a local account forever

**Where to look**

- `app/src/app/login/page.tsx`, `app/src/lib/session.ts`
- Admin → Integrations checkbox “Single sign-on”
- `app/src/lib/settings.ts` (`ph_sso`)

---

## Priority 3 — PlacementHub student profile

**Flag:** `ph_profile` (default on). **Simulated.** There is no profile editor and no pull of PH fields.

**Today**

- User record: name, email, role, college, demo login name, password hash.
- Participants change password only (`/account/password`).
- Home copy for participants: “A full PlacementHub profile editor.”

**What “done” should mean**

- Read (and optionally refresh) name, college, course, year, contact fields from PlacementHub.
- Show a read-only or lightly editable profile page in CMS.
- Team and submission screens use that profile instead of a thin name + college line.
- Decide whether CMS is allowed to write profile fields back to PH (likely no; PH remains source of truth).

**Where to look**

- Admin → Integrations “Student profile”
- `app/src/db/schema.ts` users table
- Home “Coming next” for `participant`

---

## Priority 4 — Deep links from PlacementHub

**Flag:** `ph_deeplink` (default on). **Simulated.**

**Today**

- CMS URLs are `/events/[id]/…` on `competition-management-ten.vercel.app`.
- PlacementHub cannot send a student to a specific competition with a trusted token.

**What “done” should mean**

- From a PlacementHub competition card, open CMS on that event (and the right tab: register, submit, sessions).
- Link is signed or uses SSO so a student cannot open another event’s private pages.
- Mapping table: PlacementHub competition id ↔ CMS `events.id`.

**Where to look**

- Admin → Integrations “Deep links”
- Event detail routes under `app/src/app/(app)/events/`

---

## Priority 5 — Push disclosed results to PlacementHub

**Flag:** `ph_results` (default **off**). UI text: off until that API exists.

**Today**

- Results live in CMS (scores, ranks, disclose to participants).
- Nothing is posted to PlacementHub.

**What “done” should mean**

- After disclose, optionally POST winners / scores / certificates metadata to a PlacementHub API.
- Retry, audit log, and a “last pushed at” stamp.
- Do not push while results are still private.

**Blocked on:** PlacementHub results API contract (auth, payload, idempotency).

**Where to look**

- `app/src/app/(app)/events/[id]/results/page.tsx`
- Admin → Integrations “Push results”
- Audit log already records CMS actions; extend it when push exists

---

## Priority 6 — AI assistance

> **Dropped (23 Dec 2026):** no feature needs AI, so this is not planned. The text below is kept only as history.

**Flag:** `ai_assist` (default **off**). **Placeholder.** No model is called.

**Today**

- Checkbox only. Neon also injects `COMPETITION_NEON_AI_GATEWAY_*` on Vercel; CMS does not use them.

**Possible first uses (not built)**

- Draft forum answers or announcement copy for organisers
- Summarise a team’s submission for judges
- Suggest rubric comments
- Flag incomplete submissions before a deadline

**What “done” should mean**

- Choose a provider (or Neon AI gateway) and store its key as env, not in git.
- One or two explicit actions (e.g. “Suggest a reply”) with human approval before send.
- Logging without storing full student documents in a third-party log.
- Feature stays off unless the flag is on **and** a key is present.

**Where to look**

- Admin → Integrations “AI assistance”
- Home “Coming next” for organiser / admin

---

## Priority 7 — Faculty: college dashboard

**Today**

- Faculty are assigned on the event form.
- They can see college page (`/colleges`), venues on an event, teams/submissions/Q&A on events they belong to.
- Home: “A richer college dashboard. Venues, teams and results are on each event.”

**What is missing**

- One faculty home: all students from their college, across events
- Verification of college affiliation (admin colleges list has `verifiedAt` but no faculty workflow)
- Cross-event calendar of their college’s sessions
- Export of college participation

Forum: faculty may use the discussion forum (`forum.use`).

---

## Priority 8 — Sponsor home

**Today**

- Event has a free-text `sponsor` field (company name).
- Sponsor **role** users can be members of an event and see My events / results as allowed by tabs.
- No dedicated sponsor landing page, branding kit, or lead list.
- Sponsors do **not** get the discussion forum.

**What “done” should mean**

- Home for the sponsor role: events they sponsor, disclosed results, prize list, optional brand assets.
- Clearer link between the text “sponsor” on an event and sponsor user accounts.

---

## Priority 9 — Judge reminders

**Today**

- Judges book slots, score, see submissions on events they belong to.
- No permission for forum.
- Home: “Email reminders when finals start. Scoring and session booking are on each event.”

**What is missing**

- ZeptoMail (or inbox) reminder when booking opens, 24h before a slot, and when finals / a live stage starts.
- Digest of teams assigned to their slots.

Scoring and booking themselves are **not** pending.

---

## Smaller product gaps (not on the home “Coming next” list)

These showed up in the implementation; they are worth tracking.

| Gap | Today | Suggested finish |
| --- | --- | --- |
| Organiser vs platform admin | Organiser has `users.manage` and `system.settings` (same organisation). Comment in `permissions.ts`. | Split permissions when the platform owner is a different org. |
| Session recordings | Manual URL | Graph fetch + optional S3 copy |
| S3 CORS | Presigned PUT from the browser; server upload fallback if CORS/size fails | If browser PUT 403s, add `competition-management-ten.vercel.app` to the bucket CORS (PlacementHub bucket) |
| GitHub → Vercel auto-deploy | Manual `vercel --prod` | Not wanted: deploys stay manual (decided 14 Dec) |
| Preview/dev mail | ZeptoMail env is **Production** only | Copy mail vars to Preview if preview sends mail |
| Profile completeness | No CV-style profile; files are event submissions only | Depends on PH profile (priority 3) |
| Certificates / public winner page | In-app disclose only | Public or PH-hosted certificates if CadraThon needs them |
| Notifications | Inbox + some email | Consistent email for Q&A replies, topic “needs a change”, results disclose |

---

## Environment checklist (functionality, not new features)

Confirm in Vercel → Settings → Environment Variables. Do not commit secrets.

| Purpose | Names | Status as of 14 Dec 2026 |
| --- | --- | --- |
| Database | `COMPETITION_DATABASE_URL` (and Neon set) | Production / Preview |
| Sessions | `SESSION_SECRET` | Production |
| Site URL | `APP_URL` | Production |
| Email | `ZEPTOMAIL_*` | Production only |
| Document S3 | `AWS_REGION`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `S3_BUCKET_NAME` | Production, Preview, Development. Replaced 14 Dec with the PlacementHub production bucket and the `placementhub-app` key (the old bucket and key no longer existed) |
| Teams | `MS_TENANT_ID`, `MS_CLIENT_ID`, `MS_CLIENT_SECRET`, `MS_ORGANIZER_USER`, `MS_ORGANIZER_ID` | Real values set 14 Dec (from `ms-teams.config.json`); connection test passes on production |
| Cron | `CRON_SECRET` | Production, set 14 Dec (random; Vercel sends it to `/api/cron/reminders`) |
| Ignore for CMS files | `COMPETITION_AWS_*` | Neon storage, not PlacementHub documents |

After changing env, **redeploy** production.

---

## Suggested build order

1. Fill Teams secrets, redeploy, create one real meeting, then (optional) auto recordings.  
2. PlacementHub SSO, then profile pull, then deep links.  
3. Results push once PH documents an API.  
4. Faculty dashboard and sponsor home (pure CMS, no PH API).  
5. Judge reminder emails (ZeptoMail already works).  
6. AI only after a provider and a narrow, human-approved use case.

---

## Out of scope unless asked

- Sending marketing / campaign email (ZeptoMail is for product mail; do not run a campaign unless explicitly requested).
- Changing PlacementHub production S3 IAM beyond CMS `competitions/` prefix usage.
- Rewriting features listed under “Already live”.

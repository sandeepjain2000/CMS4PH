# Features added on 28 December 2026

Competition Management System. Everything below is live on production (https://competition-management-ten.vercel.app) and pushed to GitHub (`sandeepjain2000/CMS4PH`), except where noted.

## Accounts and sign-in

- **CSV user import.** Upload name, email, role and college. Bad rows are skipped with the reason. Each new person gets an invitation email with a one-time link.
- **Forgot password.** An emailed link that works for 1 hour. The page gives the same answer whether or not the account exists.
- **Captcha.** A small sum on sign-in and on forgot password.
- **Lockout.** Five wrong passwords lock the account for 15 minutes. A password reset lifts the lock.
- **My profile.** Anyone can edit their own name.
- **Privacy policy.** A short, general page.
- **Error pages.** Custom 404 and "something went wrong" pages, and a "your session ended" note on the sign-in page.
- **Proxy sign-in.** The organiser or super admin signs in as an active faculty member, from the Users page, the Colleges list (one faculty account: signs in directly) or the college page (a "Faculty of this college" card).
  - A banner on every screen shows whose account it is and who is behind it. "Return to my account" ends it. It lasts 2 hours.
  - Only active faculty can be opened. Admin screens are closed while on behalf. The password and the name cannot be changed while on behalf.
  - "Started proxy sign-in" and "Ended proxy sign-in" are in the audit trail. Actions recorded through the main audit routine carry "(on behalf, by ...)".

## Events and dashboard

- **Archive.** A draft, closed or disclosed event can be archived and restored. Archived events leave every list.
- **Undo for stages and venues.** Deleting only hides them. A Restore button brings them back, a stage in its old place.
- **Organiser dashboard.** Live, draft and finished events, students, colleges, teams, judges, sessions and certificates, a "needs attention" list and the latest activity.

## Student registration through college links

- **Colleges screen.** Colleges are records in a table with search, Active, Disabled and All tabs, and View, Edit and Email icons. Each college has a secret link valid for 30 days. The link can be switched off, extended or replaced.
- **Email is the key.** A record's contact email cannot be changed. College name and contact person can be edited (a rename moves the college's students with it). A wrong email is fixed with "Replace the email": a new record is made and the old one is disabled. Nothing is deleted. A disabled record's link stops working and it receives no emails.
- **CSV upload of colleges.** A row whose email or college name is already in the list is ignored without an error, so a longer list uploaded later adds only the new colleges. An optional "contact person" column is read.
- **Student registration.** A student registers through the college's link with the college filled in automatically, then confirms their email before they can sign in. There is no organiser approval. Registering creates the account only (event joining is the next task).
- **Link email text.** The email that sends a college its link is editable in System settings, with a full default draft, a live preview and "Restore the default text". The email carries a button labelled "This is your unique link". Placeholders: {college}, {link}, {valid_until}.
- **Emails to colleges.** The registration link and the student list both go to the college's one contact email, with the CC address from System settings (default `support@placementhub.online`). Each send is in the audit trail.
- **Faculty view.** Faculty see each student's email status and whether they registered through the college link, and the export has an email-status column.
- **Forms keep what you typed** after a validation error (new college, edit, replace email, link text, reminder times, copy address).

## Session reminders

- **Reminder times.** The organiser sets up to 5 times before a session (for example 1 day, 4 hours and 30 minutes) on the "Session reminders" page. Email only.
- **Who is reminded.** The judge of every booked slot. Once a team is assigned, its members too. A team given the slot later gets its own reminders.
- **Rules.** One reminder per person each time. A reminder that is more than an hour late (a slot booked late) is skipped. The page lists the next sessions with their reminder times.
- **Timer (not active).** Exact times need a timer that runs every 5 minutes. Vercel's free plan allows only a daily job, so a GitHub Actions version is parked in `app/scripts/reminders-timer.github-workflow.yml`. Until the timer is set up (planned on AWS, about 18 Jan), the daily job sends the older single reminder about 36 hours before a session.

## Documents and working notes

- **Diagrams.** 15 use case and 25 sequence PlantUML scripts, one small diagram each, in the `diagrams` folder with a README.
- **To-do list.** "Owner's to-do list (read this first)" at the top of `pending.md`, grouped by due date. A steering file (`.kiro/steering/pending-items.md`) makes the assistant list all of it, including items not yet due, whenever asked what is pending.

## Tests added

| Command | What it checks | Checks |
| --- | --- | --- |
| `npm run test:accounts` | CSV import, invitations, forgot password, lockout, archive, undo, profile, error pages | 50 |
| `npm run test:registration` | Colleges list, edit, replace email, disable, upload rules, link email text, registration, email confirmation, faculty view | 108 |
| `npm run test:reminders` | Reminder logic with a fake clock (no email sent) | 30 |
| `npm run test:proxy` | Proxy sign-in, blocks, audit, return, sign-out, forged cookie | 32 |

## Problems caused and fixed on the day

- For about 10 minutes the organiser's Home page showed an error page, because the dashboard's activity query used a wrong column name. Fixed and redeployed. Other roles were not affected.
- Several new forms cleared what the person had typed after a validation error. Fixed (see above).

## Still open from this work

See the "Owner's to-do list" in `pending.md`. The first item is event joining (the organiser and faculty map students to events; students tick their events at registration).

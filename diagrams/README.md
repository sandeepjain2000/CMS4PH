# Diagrams

PlantUML scripts for the Competition Management System. Each file is one small diagram, so it stays readable when zoomed out.

Open them in the PlantUML tool you use (for example the VS Code "PlantUML" extension, or https://www.plantuml.com/plantuml), or render all of them with `java -jar plantuml.jar -tpng diagrams/**/*.puml`.

## use-case/ (one actor per diagram, the actor on the left)

| File | Actor | Shows |
| --- | --- | --- |
| 00-any-user-access | Any person with an account | Sign in, forgot password, change password, edit name, privacy policy |
| 01-student-registration | Student | Register through the college link, confirm email |
| 02-student-team-work | Student | Team, topic, submissions, Q&A, messages, survey |
| 03-student-sessions-and-results | Student | Sessions, results, payout, certificate, forum |
| 04-faculty-my-college | Faculty | My college, email status, export |
| 05-faculty-event | Faculty | Events, venues, results, forum |
| 06-judge | Judge | Book slot, join session, score, feedback |
| 07-sponsor | Sponsor | Sponsored events, prizes, winners |
| 08-super-admin-accounts | Super admin | Import, invitations, passwords, accounts |
| 09-super-admin-colleges | Super admin | Colleges, contact emails, registration links, emails to colleges |
| 10-super-admin-oversight | Super admin | Audit trail, reports, settings |
| 11-organiser-events | Organiser | Events, stages, lifecycle, archive, prizes |
| 12-organiser-teams-and-judging | Organiser | Topics, Q&A, booking, slots, Teams meetings, recordings |
| 13-organiser-results-and-communication | Organiser | Disclosure, certificates, announcements, forum, dashboard |
| 14-organiser-also-super-admin | Organiser | Points to diagrams 08 to 10: the organiser can do all of them |

The system actors (Microsoft Teams, the email service, file storage) are not drawn in the use case diagrams, to keep one actor per diagram. They appear in the sequence diagrams.

## sequence/ (one flow per diagram)

| File | Flow |
| --- | --- |
| 01-upload-colleges | Upload colleges with contact emails |
| 02-email-link-to-college | Email a college its registration link, with the copy address |
| 03-email-student-list-to-college | Email the student list to a college |
| 04-college-link-controls | Switch off, extend or replace a link |
| 05-student-registration | Student registers through the link |
| 06-confirm-email | Student confirms the email address |
| 07-sign-in-and-lockout | Sign-in with the sum and lockout |
| 08-forgot-password | Forgot password and choosing a new one |
| 09-import-users-and-invite | CSV import of users and invitation emails |
| 10-accept-invitation | Choose a password from an invitation |
| 11-judge-books-slot | Booking window and slot booking |
| 12-assign-team-creates-meeting | Assigning a team creates the Teams link |
| 13-change-team-on-slot | Changing the team on a slot |
| 14-daily-job-reminders | Daily job: missing links and reminders |
| 15-fetch-recording | Fetching a session recording |
| 16-team-submission | Team submits work |
| 17-topic-approval | Topic approval |
| 18-certificate-upload | Certificate upload |
| 19-event-lifecycle-and-disclosure | Event lifecycle and disclosing results |
| 20-stage-delete-and-restore | Delete and restore a stage |
| 21-archive-and-restore-event | Archive and restore an event |
| 22-judge-scores-team | Judge scores a team |
| 23-faculty-my-college | Faculty views and exports their college |
| 24-audit-trail-export | View and export the audit trail |
| 25-proxy-sign-in | Organiser signs in as a faculty member, and returns |

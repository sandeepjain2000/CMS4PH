# Competition Management System · Clickable prototype

A clickable prototype of the Competition Management System that works alongside PlacementHub. It is for review and sign-off before the build. There is no server: everything runs in the browser and the demo data is stored in the browser's local storage.

## Open it

Open `index.html` in a browser (double-click it, or serve the folder with any static web server) and sign in with one of these usernames. The password is not checked.

| Username | Role |
|---|---|
| `organizer` | Event organiser |
| `student` | Participant (team lead) |
| `judge` | Judge |
| `faculty` | Faculty guide |
| `sponsor` | Sponsor |
| `SuperAdmin` | Platform administrator |

Use **Reset demo data** in the account menu to go back to the original sample data.

## Files

| File | What it is |
|---|---|
| `index.html` | Sign in, student registration, forgot password |
| `data.js` | Demo data (events, teams, submissions, judges, colleges) |
| `core.js` | Shared store, layout, sidebar, tables, dialogs |
| `features.js` | Messages, announcements, sessions with judges, venues, colleges, prizes, surveys |
| `organiser.js`, `participant.js`, `judge.js`, `faculty.js`, `sponsor.js`, `admin.js` | One app per role, each with its `.html` page |
| `styles.css`, `proto.css` | Styles |
| `static/` | The earlier static wireframe (kept for reference, not maintained) |

## Notes

- Google Meet, Google Calendar, email (ZeptoMail), Google Pay and the AI features are simulated. Nothing connects to a real service.
- The demo runs on a fixed date: Wed 9 Dec 2026, 10:30 IST.
- The requirements are in *Competition Management System Requirements v0.5* (not in this repository).

/* Fixed demo sign-ins for the QA environment. The password is always the username followed by 123.
   Listed on the sign-in page (System settings can hide the list) and put back by "Restore demo passwords".
   Emails are real aliases of the placementhub.online Zoho mailbox, so mail sent through ZeptoMail does not bounce.
   No imports, so the seed script can use this file too. */
export type DemoRole = 'organiser' | 'admin' | 'participant' | 'faculty' | 'judge' | 'sponsor';
export type DemoAccount = { id: string; username: string; password: string; name: string; email: string; role: DemoRole; college?: string; org?: string; note: string };

const WIT = 'Westbridge Institute of Technology', NCE = 'Northfield College of Engineering';
const A = (id: string, username: string, name: string, email: string, role: DemoRole, note: string, extra: { college?: string; org?: string } = {}): DemoAccount =>
  ({ id, username, password: username + '123', name, email, role, note, ...extra });

export const DEMO_ACCOUNTS: DemoAccount[] = [
  A('u-kavita', 'organizer', 'Kavita Menon', 'alias1@placementhub.online', 'organiser', 'Runs all events. Has every permission, including users, passwords and system settings.'),
  A('u-sandeep', 'superadmin', 'Sandeep Jain', 'alias2@placementhub.online', 'admin', 'Users, passwords and system settings only. No event work and no forum.'),
  A('u-rohan-sharma', 'student', 'Rohan Sharma', 'alias3@placementhub.online', 'participant', 'Team lead, Business Plan Competition 2026', { college: WIT }),
  A('u-neha-iyer', 'student2', 'Neha Iyer', 'alias4@placementhub.online', 'participant', 'Team member, Business Plan Competition 2026', { college: WIT }),
  A('u-aman-verma', 'student3', 'Aman Verma', 'alias5@placementhub.online', 'participant', 'Team member, Business Plan Competition 2026', { college: WIT }),
  A('u-sara-thomas', 'student4', 'Sara Thomas', 'newalias1@placementhub.online', 'participant', 'Individual entry, AI for Civic Problems Challenge', { college: NCE }),
  A('u-meera', 'faculty', 'Prof. Meera Nair', 'newalias2@placementhub.online', 'faculty', 'Faculty guide at Westbridge', { college: WIT }),
  A('u-rahul', 'faculty2', 'Prof. Rahul Bose', 'newalias3@placementhub.online', 'faculty', 'Faculty guide at Northfield', { college: NCE }),
  A('u-arvind', 'judge', 'Dr. Arvind Kulkarni', 'newalias4@placementhub.online', 'judge', 'Judge, Business Plan Competition 2026 and Green Campus Ideathon', { org: WIT }),
  A('u-priya', 'judge2', 'Priya Deshmukh', 'newalias6@placementhub.online', 'judge', 'Judge, Business Plan Competition 2026', { org: 'Northwind Capital' }),
  A('u-anita', 'sponsor', 'Anita Desai', 'newalias7@placementhub.online', 'sponsor', 'Sponsor of Business Plan Competition 2026', { org: 'Northwind Capital' }),
];

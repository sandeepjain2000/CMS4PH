/* The default text of the email that sends a college its registration link. The organiser can change it in System settings.
   No imports, so lib/settings.ts can use it. Placeholders in curly brackets are filled in for each college. */
export const LINK_PLACEHOLDERS = { college: 'the college name', link: 'the college\'s unique registration link', valid_until: 'the date the link stops working' } as const;

export const DEFAULT_LINK_SUBJECT = 'Student registration link for {college}';

export const DEFAULT_LINK_BODY = `Dear {college},

We are running inter-college competitions and would like your students to take part. Please share the link below with your students.

This is your unique link: {link}

Each student opens the link, enters their name, email address and a password, and then confirms the email address using a message we send them. Their college is filled in automatically from the link. The link is valid until {valid_until}. Please share it only with your students and do not post it publicly.

If the link stops working, or you would like us to send it again, just write to us.

Warm regards,
The Competitions Team`;

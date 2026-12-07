import { Bullets, H1, H2, Notice, P, PublicPage, Small } from '@/components/public-shell';

/** Mirrors backend/docs/privacy-policy.md. Keep the two in step. */
export default function Privacy() {
  return (
    <PublicPage title="Privacy policy" description="What Personal AI Agent stores, why, who it is shared with, and how to see or delete it.">
      <H1>Privacy policy</H1>
      <Notice>Draft for review. Items in [square brackets] are filled in before launch.</Notice>
      <P>
        Personal AI Agent is a personal assistant run by [operator name and address]. This page explains what we store, why,
        who it is shared with, and how you can see or delete it.
      </P>

      <H2>What we store</H2>
      <Bullets items={[
        'Your email address and name, and your Google profile picture if you sign in with Google: to create your account and sign you in.',
        'Your password, stored only as an Argon2id hash: to sign you in with email and password.',
        'Sign-in sessions (device name and times): to keep you signed in and let you sign out other devices.',
        'Tasks, reminders, trips, saved places, news interests and alert settings: to provide each assistant.',
        'If you turn on WhatsApp alerts: your phone number.',
        'If you connect Gmail or Outlook: your recent messages (sender, subject, date and a short snippet) are read from your mailbox when you open the Email page, and held in the server’s memory for a few minutes so the page is quick. Thread summaries are made on request and kept in memory for up to an hour. None of this is written to our database. Only the time we last looked for new mail is saved. For the number of days you choose (3, 7, 14 or 30; 14 unless you change it).',
        'If you connect Google Calendar, Gmail or Outlook: access tokens, encrypted with AES-256-GCM.',
        'A log of security events, such as a password change.',
      ]} />
      <P>Personal AI Agent never sends email, never books travel and never makes payments.</P>

      <H2>Who we share data with</H2>
      <P>We don’t sell your data or use it for advertising. We share only what each service needs:</P>
      <Bullets items={[
        'Google: sign-in, and Calendar and Gmail if you connect them.',
        'Microsoft: Outlook mail, if you connect it.',
        'Open-Meteo: the coordinates of your saved places and trips, for forecasts.',
        'Expo, Google Firebase and Apple: your push token and alert text, to deliver push notifications.',
        'Meta (WhatsApp), only if you turn it on: your phone number and alert text.',
        'Our email provider [name]: your email address and alert or export emails.',
        'Our AI model provider [name], only if enabled: the text needed for a summary or plan.',
        'Our hosting provider [name], where the database runs.',
      ]} />

      <H2>Your choices</H2>
      <P>
        In the app, under Settings › Account, you can email yourself a copy of your data, change your password, sign out of all
        devices, and delete your account. Deleting removes your data straight away and revokes access to your Google account (for Microsoft, it deletes the stored access).
        You can disconnect Google and Microsoft services and turn off any alert channel at any time.
      </P>

      <H2>Security</H2>
      <P>
        Passwords are hashed with Argon2id, Google and Microsoft tokens are encrypted, and all connections use HTTPS. On the website, your
        sign-in is kept in a secure, HTTP-only cookie that page scripts can’t read. Sign-in attempts are rate-limited and
        accounts lock after repeated failures.
      </P>

      <H2>Contact</H2>
      <P>Privacy questions: [privacy contact email].</P>
      <Small>Last updated: [date]</Small>
    </PublicPage>
  );
}

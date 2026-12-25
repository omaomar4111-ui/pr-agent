import nodemailer from 'nodemailer';

/** The platform's Gmail account, or null when it is not configured. */
export function mailer(): { user: string; send(m: { to: string; subject: string; text: string; from?: string }): Promise<void> } | null {
  // Google shows app passwords in groups; copying them can bring (non-breaking) spaces along.
  const user = (process.env.SMTP_USER || process.env.GMAIL_USER)?.trim();
  const pass = process.env.SMTP_PASS || process.env.GMAIL_APP_PASSWORD?.replace(/\s/g, '');
  if (!user || !pass) return null;
  const transport = nodemailer.createTransport({ service: 'gmail', auth: { user, pass } });
  return {
    user,
    async send({ to, subject, text, from }) {
      await transport.sendMail({ from: `"${from ?? 'PR Agent'}" <${user}>`, to, subject, text });
    },
  };
}

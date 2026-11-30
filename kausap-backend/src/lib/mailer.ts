import nodemailer from "nodemailer";

const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, MAIL_FROM } = process.env;

const transporter = SMTP_HOST
  ? nodemailer.createTransport({
      host: SMTP_HOST,
      port: Number(SMTP_PORT) || 587,
      secure: Number(SMTP_PORT) === 465,
      auth: SMTP_USER ? { user: SMTP_USER, pass: SMTP_PASS } : undefined,
    })
  : null;

/**
 * Sends a plain-text email over SMTP. Without SMTP_HOST the message is printed
 * instead, so local development works with no mail server. In production a
 * missing SMTP_HOST throws, so verification/reset links never silently vanish.
 */
export async function sendMail(to: string, subject: string, text: string) {
  if (!transporter) {
    if (process.env.NODE_ENV === "production") {
      throw new Error("SMTP_HOST is not configured; cannot send email");
    }
    console.log(`\n📧 [dev mail] To: ${to}\nSubject: ${subject}\n${text}\n`);
    return;
  }

  await transporter.sendMail({
    from: MAIL_FROM || SMTP_USER || "Kausap <no-reply@kausap.ai>",
    to,
    subject,
    text,
  });
}

import dotenv from "dotenv";
import nodemailer from "nodemailer";

dotenv.config();

export function getEmailConfiguration() {
  const { SMTP_HOST, SMTP_PORT, SMTP_SECURE, SMTP_USER, SMTP_PASS, MAIL_FROM, APP_BASE_URL } = process.env;
  if (!SMTP_HOST || !SMTP_PORT || !MAIL_FROM || !APP_BASE_URL) return null;
  if (Boolean(SMTP_USER) !== Boolean(SMTP_PASS)) return null;
  if (SMTP_SECURE && !["true", "false"].includes(SMTP_SECURE.toLowerCase())) return null;

  const port = Number(SMTP_PORT);
  if (!Number.isInteger(port) || port < 1 || port > 65535) return null;

  let baseUrl;
  try {
    baseUrl = new URL(APP_BASE_URL);
  } catch {
    return null;
  }
  if (
    !["http:", "https:"].includes(baseUrl.protocol) ||
    (baseUrl.protocol === "http:" && !["localhost", "127.0.0.1", "::1"].includes(baseUrl.hostname))
  ) {
    return null;
  }

  return {
    host: SMTP_HOST,
    port,
    secure: SMTP_SECURE ? SMTP_SECURE.toLowerCase() === "true" : port === 465,
    ...(SMTP_USER ? { auth: { user: SMTP_USER, pass: SMTP_PASS } } : {}),
    from: MAIL_FROM,
    baseUrl,
  };
}

export async function sendPasswordResetEmail(configuration, email, token) {
  const resetUrl = new URL(configuration.baseUrl);
  resetUrl.hash = `reset-password?token=${encodeURIComponent(token)}`;

  const transporter = nodemailer.createTransport({
    host: configuration.host,
    port: configuration.port,
    secure: configuration.secure,
    ...(configuration.auth ? { auth: configuration.auth } : {}),
  });
  await transporter.sendMail({
    from: configuration.from,
    to: email,
    subject: "Reset your RASOIFIT password",
    text: `Use this link to reset your RASOIFIT password within 60 minutes:\n\n${resetUrl.href}\n\nIf you did not request this change, you can ignore this email.`,
    html: `<p>Use this link to reset your RASOIFIT password within 60 minutes:</p><p><a href="${resetUrl.href}">Reset password</a></p><p>If you did not request this change, you can ignore this email.</p>`,
  });
}

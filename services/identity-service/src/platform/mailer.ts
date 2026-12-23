import nodemailer, { type Transporter } from 'nodemailer'
import { env } from '../config/env.ts'
import { logger } from './logger.ts'

let transport: Transporter | null | undefined

function getTransport() {
  if (transport !== undefined) return transport
  transport = env.SMTP_URL ? nodemailer.createTransport(env.SMTP_URL) : null
  return transport
}

const BRAND = {
  primary: '#1e3a8a',
  accent: '#0d9488',
  ink: '#0f172a',
  muted: '#64748b',
  line: '#e2e8f0',
  bg: '#f1f5f9',
}

function escapeHtml(value: string) {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

type EmailContent = {
  title: string
  greeting: string
  paragraphs: string[]
  cta?: { label: string; url: string }
  code?: string
  note?: string
}

function renderEmailHtml(content: EmailContent) {
  const paragraphs = content.paragraphs
    .map(
      (p) =>
        `<p style="margin:0 0 16px;font-size:14px;line-height:1.6;color:${BRAND.ink};">${escapeHtml(p)}</p>`,
    )
    .join('')

  const cta = content.cta
    ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 20px;"><tr><td style="border-radius:10px;background:linear-gradient(135deg,${BRAND.primary},${BRAND.accent});">
         <a href="${escapeHtml(content.cta.url)}" style="display:inline-block;padding:13px 28px;font-size:14px;font-weight:700;color:#ffffff;text-decoration:none;letter-spacing:0.01em;">${escapeHtml(content.cta.label)}</a>
       </td></tr></table>
       <p style="margin:0 0 16px;font-size:12px;line-height:1.5;color:${BRAND.muted};word-break:break-all;">If the button doesn't work, paste this link into your browser:<br/><a href="${escapeHtml(content.cta.url)}" style="color:${BRAND.primary};">${escapeHtml(content.cta.url)}</a></p>`
    : ''

  const code = content.code
    ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 20px;"><tr><td style="border:1px dashed ${BRAND.line};border-radius:12px;background:#f8fafc;padding:18px 32px;text-align:center;">
         <span style="font-size:28px;font-weight:800;letter-spacing:8px;color:${BRAND.primary};font-family:monospace;">${escapeHtml(content.code)}</span>
       </td></tr></table>`
    : ''

  const note = content.note
    ? `<p style="margin:0 0 16px;font-size:12px;line-height:1.5;color:${BRAND.muted};">${escapeHtml(content.note)}</p>`
    : ''

  return `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/></head>
<body style="margin:0;padding:0;background:${BRAND.bg};font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${BRAND.bg};padding:32px 16px;">
    <tr><td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;">
        <!-- Brand header -->
        <tr><td style="padding:0 8px 20px;">
          <table role="presentation" cellpadding="0" cellspacing="0"><tr>
            <td style="width:36px;height:36px;border-radius:10px;background:linear-gradient(135deg,${BRAND.primary},${BRAND.accent});text-align:center;vertical-align:middle;color:#fff;font-size:18px;font-weight:800;">C</td>
            <td style="padding-left:10px;font-size:18px;font-weight:800;color:${BRAND.ink};letter-spacing:-0.02em;">CareShield</td>
          </tr></table>
        </td></tr>
        <!-- Card -->
        <tr><td style="background:#ffffff;border:1px solid ${BRAND.line};border-radius:16px;padding:32px 28px;box-shadow:0 4px 16px rgba(15,23,42,0.06);">
          <h1 style="margin:0 0 6px;font-size:20px;font-weight:800;color:${BRAND.ink};letter-spacing:-0.02em;">${escapeHtml(content.title)}</h1>
          <p style="margin:0 0 20px;font-size:14px;color:${BRAND.muted};">${escapeHtml(content.greeting)}</p>
          ${paragraphs}
          ${code}
          ${cta}
          ${note}
        </td></tr>
        <!-- Footer -->
        <tr><td style="padding:20px 8px 0;text-align:center;">
          <p style="margin:0;font-size:11px;line-height:1.5;color:#94a3b8;">
            CareShield Health Insurance<br/>
            This is an automated message — please do not reply.
          </p>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`
}

async function deliver(input: {
  kind: 'password_reset' | 'staff_invite' | 'email_verification'
  to: string
  subject: string
  text: string
  html: string
  logPayload: Record<string, string>
}) {
  const mailer = getTransport()
  if (!mailer) {
    if (env.NODE_ENV === 'production') {
      throw new Error(`SMTP_URL is required to deliver ${input.kind.replace('_', ' ')} emails in production`)
    }
    logger.warn(input.logPayload, `SMTP_URL is not configured; ${input.kind.replace('_', ' ')} details logged instead of emailed`)
    return
  }

  await mailer.sendMail({
    from: env.MAIL_FROM,
    to: input.to,
    subject: input.subject,
    text: input.text,
    html: input.html,
  })
}

export async function sendPasswordResetEmail(input: {
  to: string
  displayName: string
  resetUrl: string
}) {
  const minutes = Math.round(env.PASSWORD_RESET_TOKEN_TTL_SECONDS / 60)
  const text = [
    `Hi ${input.displayName},`,
    '',
    'We received a request to reset your CareShield password.',
    `Use this link to choose a new password (valid for ${minutes} minutes):`,
    '',
    input.resetUrl,
    '',
    'If you did not request a password reset, you can ignore this email.',
  ].join('\n')

  await deliver({
    kind: 'password_reset',
    to: input.to,
    subject: 'Reset your CareShield password',
    text,
    html: renderEmailHtml({
      title: 'Reset your password',
      greeting: `Hi ${input.displayName},`,
      paragraphs: ['We received a request to reset your CareShield password.'],
      cta: { label: 'Choose a new password', url: input.resetUrl },
      note: `This link is valid for ${minutes} minutes and can only be used once. If you did not request a password reset, you can ignore this email.`,
    }),
    logPayload: { to: input.to, resetUrl: input.resetUrl },
  })
}

export async function sendStaffInviteEmail(input: {
  to: string
  displayName: string
  inviteUrl: string
}) {
  const minutes = Math.round(env.PASSWORD_RESET_TOKEN_TTL_SECONDS / 60)
  const text = [
    `Hi ${input.displayName},`,
    '',
    'An administrator has created a CareShield account for you.',
    `Use this link to set your password and activate your account (valid for ${minutes} minutes):`,
    '',
    input.inviteUrl,
    '',
    'If you were not expecting this invitation, you can ignore this email.',
  ].join('\n')

  await deliver({
    kind: 'staff_invite',
    to: input.to,
    subject: "You're invited to CareShield",
    text,
    html: renderEmailHtml({
      title: "You're invited to CareShield",
      greeting: `Hi ${input.displayName},`,
      paragraphs: [
        'An administrator has created a CareShield account for you.',
        'Click below to set your password and activate your account. Once activated, you can sign in and complete your MFA setup.',
      ],
      cta: { label: 'Accept invitation & set password', url: input.inviteUrl },
      note: `This invitation link is valid for ${minutes} minutes and can only be used once. If you were not expecting this invitation, you can ignore this email.`,
    }),
    logPayload: { to: input.to, inviteUrl: input.inviteUrl },
  })
}

export async function sendEmailVerificationEmail(input: {
  to: string
  displayName: string
  code: string
}) {
  const minutes = Math.round(env.EMAIL_VERIFICATION_CODE_TTL_SECONDS / 60)
  const text = [
    `Hi ${input.displayName},`,
    '',
    'Welcome to CareShield. Use this verification code to confirm your email address:',
    '',
    input.code,
    '',
    `The code is valid for ${minutes} minutes.`,
    'If you did not create an account, you can ignore this email.',
  ].join('\n')

  await deliver({
    kind: 'email_verification',
    to: input.to,
    subject: 'Verify your CareShield email address',
    text,
    html: renderEmailHtml({
      title: 'Verify your email address',
      greeting: `Hi ${input.displayName},`,
      paragraphs: ['Welcome to CareShield. Use the code below to confirm your email address and continue your account setup.'],
      code: input.code,
      note: `The code is valid for ${minutes} minutes. If you did not create an account, you can ignore this email.`,
    }),
    logPayload: { to: input.to, code: input.code },
  })
}

import { createSmtpSender } from '../email/smtp.js'

const subjects = {
  signup: 'Verify your Eshloria email address',
  login: 'Your Eshloria sign-in code',
  reset: 'Reset your Eshloria password',
}

export function createCodeMailer(send = createSmtpSender()) {
  if (!send) return null
  return async ({ email, purpose, code }) => {
    await send({
      to: email,
      subject: subjects[purpose],
      text: `Your Eshloria code is ${code}. It expires in 10 minutes. If you didn't request this code, you can ignore this email.`,
    })
  }
}

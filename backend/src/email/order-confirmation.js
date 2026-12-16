import { fileURLToPath } from 'node:url'
import { STORE_SETTINGS } from '../../../frontend/src/catalog.js'

const logoPath = fileURLToPath(new URL('../../../frontend/public/images/eshloria-logo.png', import.meta.url))
const currency = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' })
const dateFormat = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata' })
const money = paise => currency.format(Number(paise) / 100)
const escapeHtml = value => String(value).replace(/[&<>"']/g, character => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[character])

function confirmationUrl(origin, reference) {
  if (!origin) return null
  try {
    const base = new URL(origin)
    if (base.protocol !== 'https:' || base.username || base.password) return null
    const link = new URL('/thank-you', base)
    link.searchParams.set('order', reference)
    return link.href
  } catch {
    return null
  }
}

export function orderConfirmationMessage(order, lines, {
  storefrontUrl = process.env.ORDER_EMAIL_STOREFRONT_URL || process.env.AUTH_ORIGIN,
} = {}) {
  const reference = order.public_id
  const paidDate = dateFormat.format(new Date(order.paid_at))
  const total = money(order.total_paise)
  const shipping = Number(order.shipping_paise) ? money(order.shipping_paise) : 'Free'
  const support = STORE_SETTINGS.email
  const orderUrl = confirmationUrl(storefrontUrl, reference)
  const orderLinkLabel = order.guest ? 'View order in your checkout browser' : 'View order'
  const addressedName = order.recipient_name
  const testNotice = order.payment_mode === 'test' ? 'Test Mode order. No real payment was collected.' : ''
  const lineSummary = lines.map(line => ({
    name: line.product_name,
    size: line.pack_label,
    quantity: line.quantity,
    amount: money(line.total_paise),
  }))
  const itemRows = lineSummary.map(item => `
    <tr>
      <td style="padding:14px 10px 14px 0;border-bottom:1px solid #e8ddca;vertical-align:top">
        <strong style="color:#241b13">${escapeHtml(item.name)}</strong>
        <br><span style="color:#61584b;font-size:13px">${escapeHtml(item.size)} &middot; Qty ${item.quantity}</span>
      </td>
      <td align="right" style="padding:14px 0;border-bottom:1px solid #e8ddca;vertical-align:top;white-space:nowrap">
        ${escapeHtml(item.amount)}
      </td>
    </tr>`).join('')
  const html = `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Eshloria order confirmation</title></head>
<body style="margin:0;padding:0;background:#f4ede1;color:#241b13;font-family:Arial,sans-serif">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all">Payment received for your Eshloria order. View your items and total paid.</div>
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f4ede1">
    <tr><td align="center" style="padding:24px 12px">
      <!--[if mso]><table role="presentation" width="600" align="center"><tr><td><![endif]-->
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;background:#fffdf9;border:1px solid #e8ddca">
        <tr><td align="center" style="background:#181410;border-top:4px solid #c4a16b;padding:24px 18px 22px">
          <img src="cid:eshloria-logo" width="48" height="48" alt="" style="display:block;margin:0 auto 10px;border:0">
          <div style="font-family:Georgia,serif;font-size:26px;letter-spacing:4px;color:#f0d7ad">ESHLORIA</div>
          <div style="margin-top:5px;text-transform:uppercase;letter-spacing:2px;font-size:10px;color:#dfcdb2">Beauty &amp; Wellness</div>
        </td></tr>
        <tr><td align="center" style="padding:33px 24px 25px;background:#faf4e9">
          <h1 style="margin:0 0 12px;font-family:Georgia,serif;font-size:32px;line-height:1.15;font-weight:normal;color:#241b13">Thank you for your order</h1>
          <p style="margin:0;line-height:1.55;color:#61584b">Hi ${escapeHtml(addressedName)}, your payment has been received and your order is confirmed.</p>
          ${testNotice ? `<p style="margin:12px 0 0;color:#61584b">${testNotice}</p>` : ''}
        </td></tr>
        <tr><td style="padding:26px 24px 32px">
          <h2 style="margin:0 0 10px;font-family:Georgia,serif;font-size:24px;line-height:1.2;font-weight:normal">Order summary</h2>
          <p style="margin:0 0 16px;color:#61584b;font-size:13px;line-height:1.55">
            Order reference <strong style="color:#241b13;overflow-wrap:anywhere">${escapeHtml(reference)}</strong><br>
            Paid on ${escapeHtml(paidDate)}
          </p>
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="font-size:15px;line-height:1.45">
            ${itemRows}
            <tr><td style="padding:14px 8px 14px 0">Shipping</td><td align="right" style="padding:14px 0">${escapeHtml(shipping)}</td></tr>
            <tr><td style="background:#f4e9d5;padding:13px 12px"><strong>Total paid</strong></td><td align="right" style="background:#f4e9d5;padding:13px 12px;white-space:nowrap"><strong>${escapeHtml(total)}</strong></td></tr>
          </table>
          ${orderUrl ? `<table role="presentation" cellspacing="0" cellpadding="0" style="margin:23px auto 0">
            <tr><td align="center" bgcolor="#272018" style="padding:14px 23px;border-radius:4px">
              <a href="${escapeHtml(orderUrl)}" style="display:inline-block;color:#fff5e3;font-weight:bold;text-decoration:none">${orderLinkLabel}</a>
            </td></tr>
          </table>` : ''}
        </td></tr>
        <tr><td align="center" style="border-top:1px solid #e8ddca;padding:20px 22px;color:#61584b;font-size:13px;line-height:1.65">
          Questions about your order? <a href="mailto:${escapeHtml(support)}" style="color:#67451d">${escapeHtml(support)}</a>
        </td></tr>
      </table>
      <!--[if mso]></td></tr></table><![endif]-->
    </td></tr>
  </table>
</body>
</html>`
  const text = [
    'Eshloria Beauty & Wellness',
    '',
    ...(testNotice ? [testNotice, ''] : []),
    `Hi ${addressedName}, your payment has been received and your order is confirmed.`,
    `Order reference: ${reference}`,
    `Paid on: ${paidDate}`,
    '',
    ...lineSummary.map(item => `${item.name} (${item.size}) × ${item.quantity} — ${item.amount}`),
    `Shipping: ${shipping}`,
    `Total paid: ${total}`,
    ...(orderUrl ? ['', `${orderLinkLabel}: ${orderUrl}`] : []),
    '',
    `Questions about your order? Email ${support}.`,
  ].join('\n')

  return {
    to: order.recipient_email,
    replyTo: support,
    messageId: `<order-confirmation-${order.delivery_key}@eshloria.com>`,
    subject: (testNotice ? '[Test Mode] ' : '') + 'Your Eshloria order is confirmed',
    text,
    html,
    attachments: [{ filename: 'eshloria-logo.png', path: logoPath, cid: 'eshloria-logo', contentType: 'image/png' }],
  }
}

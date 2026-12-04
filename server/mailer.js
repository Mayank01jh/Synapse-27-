'use strict';

const nodemailer = require('nodemailer');

let cachedTransporter = null;
let isEthereal = false;

async function getTransporter() {
  if (cachedTransporter) return { transporter: cachedTransporter, isEthereal };

  const host = process.env.SMTP_HOST;
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;

  if (host && user && pass) {
    const port = Number(process.env.SMTP_PORT || 465);
    const secure = process.env.SMTP_SECURE ? process.env.SMTP_SECURE === 'true' : port === 465;
    cachedTransporter = nodemailer.createTransport({
      host,
      port,
      secure,
      auth: { user, pass }
    });
    isEthereal = false;
    return { transporter: cachedTransporter, isEthereal };
  }

  if (process.env.DISABLE_ETHEREAL === 'true') {
    cachedTransporter = nodemailer.createTransport({ jsonTransport: true });
    isEthereal = false;
    return { transporter: cachedTransporter, isEthereal };
  }

  try {
    const testAccount = await nodemailer.createTestAccount();
    cachedTransporter = nodemailer.createTransport({
      host: 'smtp.ethereal.email',
      port: 587,
      secure: false,
      auth: {
        user: testAccount.user,
        pass: testAccount.pass
      }
    });
    isEthereal = true;
    return { transporter: cachedTransporter, isEthereal };
  } catch {
    cachedTransporter = nodemailer.createTransport({ jsonTransport: true });
    isEthereal = false;
    return { transporter: cachedTransporter, isEthereal };
  }
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildTicketEmailHtml({ ticket, eventMeta, qrCid, verifyUrl, printUrl }) {
  const safeName = escapeHtml(ticket.full_name);
  const safeCollege = escapeHtml(ticket.college);
  const safeEvent = escapeHtml(ticket.event_name);
  const safeTrack = escapeHtml(String(ticket.track || '').toUpperCase());
  const safeRole = escapeHtml(ticket.role);
  const safeTicketId = escapeHtml(ticket.ticket_id);
  const safePaymentId = escapeHtml(ticket.payment_id || 'FREE-PASS');
  const safeVenue = escapeHtml(eventMeta?.venue || 'IILM University, Gurugram');
  const safeGate = escapeHtml(eventMeta?.gate || 'Main Gate — IILM Campus');
  const safeTime = escapeHtml(eventMeta?.reportingTime || '19 Jan 2027, 08:00 AM IST');
  const amountText = Number(ticket.amount || 0) === 0 ? '₹0 (FREE)' : `₹${Number(ticket.amount)}`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>SYNAPSE '27 Digital Pass — ${safeTicketId}</title>
</head>
<body style="margin:0;padding:24px;background:#f8fafc;color:#0f172a;font-family:'Courier New',Courier,monospace;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:620px;margin:0 auto;background:#ffffff;border:3px solid #0f172a;box-shadow:8px 8px 0 #4f46e5;">
    <tr>
      <td style="padding:20px 24px;background:#4f46e5;color:#ffffff;border-bottom:3px solid #0f172a;">
        <div style="font-size:11px;font-weight:bold;letter-spacing:2px;text-transform:uppercase;">SYNAPSE '27 | VERVE CLUB, IILM UNIVERSITY GURUGRAM</div>
        <div style="font-size:24px;font-weight:900;letter-spacing:-0.5px;margin-top:4px;">OFFICIAL ADMISSION PASS</div>
      </td>
    </tr>
    <tr>
      <td style="padding:24px;">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
          <tr>
            <td style="vertical-align:top;padding-right:16px;">
              <div style="font-size:11px;color:#64748b;letter-spacing:1.5px;">TICKET SERIAL</div>
              <div style="font-size:22px;font-weight:900;color:#4f46e5;margin:4px 0 16px 0;">${safeTicketId}</div>

              <div style="font-size:11px;color:#64748b;letter-spacing:1.5px;">ATTENDEE</div>
              <div style="font-size:16px;font-weight:bold;color:#0f172a;margin:2px 0 10px 0;">${safeName}</div>

              <div style="font-size:11px;color:#64748b;letter-spacing:1.5px;">INSTITUTION</div>
              <div style="font-size:13px;color:#334155;margin:2px 0 10px 0;">${safeCollege}</div>

              <div style="font-size:11px;color:#64748b;letter-spacing:1.5px;">EVENT & TRACK</div>
              <div style="font-size:14px;font-weight:bold;color:#0f172a;margin:2px 0 6px 0;">${safeEvent}</div>
              <div style="display:inline-block;padding:2px 8px;background:#eef2ff;border:1px solid #4f46e5;color:#4f46e5;font-size:11px;font-weight:bold;">${safeTrack} • ${safeRole}</div>
            </td>
            <td width="170" style="vertical-align:top;text-align:center;background:#f8fafc;padding:10px;border:2px solid #0f172a;">
              <img src="cid:${qrCid}" alt="Gate QR Code" width="150" height="150" style="display:block;margin:0 auto;" />
              <div style="font-size:10px;color:#0f172a;font-weight:bold;margin-top:6px;">SCAN AT ENTRY GATE</div>
            </td>
          </tr>
        </table>

        <div style="margin-top:20px;padding:14px;background:#f8fafc;border:1px solid #cbd5e1;">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="4" style="font-size:12px;">
            <tr>
              <td style="color:#64748b;">DATES:</td>
              <td style="color:#0f172a;font-weight:bold;">19th – 20th January 2027 (8:00 AM – 6:00 PM)</td>
            </tr>
            <tr>
              <td style="color:#64748b;">VENUE:</td>
              <td style="color:#0f172a;font-weight:bold;">${safeVenue}</td>
            </tr>
            <tr>
              <td style="color:#64748b;">ENTRY GATE:</td>
              <td style="color:#4f46e5;font-weight:bold;">${safeGate}</td>
            </tr>
            <tr>
              <td style="color:#64748b;">REPORTING TIME:</td>
              <td style="color:#0f172a;">${safeTime}</td>
            </tr>
            <tr>
              <td style="color:#64748b;">PAYMENT ID:</td>
              <td style="color:#0f172a;">${safePaymentId} (${amountText})</td>
            </tr>
          </table>
        </div>

        <div style="margin-top:16px;padding:12px;border-left:4px solid #4f46e5;background:#eef2ff;font-size:11px;color:#1e293b;line-height:1.5;">
          <strong style="color:#4f46e5;">SECURITY WATERMARK // VERIFIED VISITOR PASS</strong><br/>
          All visiting students must carry a valid College Photo ID along with this QR pass for main-gate clearance.
        </div>

        <div style="margin-top:18px;text-align:center;">
          <a href="${escapeHtml(printUrl)}" style="display:inline-block;padding:10px 18px;background:#4f46e5;color:#ffffff;text-decoration:none;font-weight:bold;font-size:12px;border:2px solid #0f172a;">VIEW / PRINT DIGITAL TICKET</a>
          <span style="display:inline-block;width:10px;"></span>
          <a href="${escapeHtml(verifyUrl)}" style="display:inline-block;padding:10px 18px;background:#ffffff;color:#0f172a;text-decoration:none;font-weight:bold;font-size:12px;border:2px solid #0f172a;">GATE VERIFY LINK</a>
        </div>
      </td>
    </tr>
    <tr>
      <td style="padding:14px 24px;background:#f1f5f9;border-top:2px solid #0f172a;font-size:11px;color:#475569;text-align:center;">
        Initiated by VERVE Club, IILM University | Site by Mayank
      </td>
    </tr>
  </table>
</body>
</html>`;
}

async function sendTicketEmail({ ticket, eventMeta, qrDataUrl, baseUrl }) {
  const { transporter, isEthereal: etherealMode } = await getTransporter();
  const qrCid = `qr-${ticket.ticket_id}@synapse2027.iilm.edu`;
  const base64Data = qrDataUrl.replace(/^data:image\/png;base64,/, '');
  const origin = baseUrl || process.env.PUBLIC_BASE_URL || 'http://localhost:3000';
  const verifyUrl = `${origin}/verify.html?ticket=${encodeURIComponent(ticket.ticket_id)}`;
  const printUrl = `${origin}/?ticket=${encodeURIComponent(ticket.ticket_id)}#ticket`;

  const html = buildTicketEmailHtml({ ticket, eventMeta, qrCid, verifyUrl, printUrl });

  const from = process.env.EMAIL_FROM || '"SYNAPSE 2027" <verve.synapse2027@iilm.edu>';
  const info = await transporter.sendMail({
    from,
    to: ticket.email,
    subject: `[SYNAPSE '27] Confirmed Pass ${ticket.ticket_id} — ${ticket.event_name}`,
    text: `SYNAPSE '27 | VERVE Club IILM University\nDates: 19-20 Jan 2027\nTicket ID: ${ticket.ticket_id}\nAttendee: ${ticket.full_name}\nEvent: ${ticket.event_name}\nGate: ${eventMeta?.gate || 'Main Gate'}\nVerify: ${verifyUrl}\n\nInitiated by VERVE Club, IILM University | Site by Mayank`,
    html,
    attachments: [
      {
        filename: `${ticket.ticket_id}-qr.png`,
        content: Buffer.from(base64Data, 'base64'),
        cid: qrCid
      }
    ]
  });

  const previewUrl = etherealMode ? nodemailer.getTestMessageUrl(info) || undefined : undefined;
  return {
    emailSent: true,
    messageId: info.messageId,
    emailPreviewUrl: previewUrl
  };
}

module.exports = { sendTicketEmail };

import Notification from '../models/Notification.js';
import Loan from '../models/Loan.js';
import Member from '../models/Member.js';
import Savings from '../models/Savings.js';
import { applyAutomatedPenalties, computeLoanSummary } from './loanEngine.js';

export const formatUgandaPhone = (raw = '') => {
  const digits = String(raw).replace(/[^\d+]/g, '');
  if (!digits) return '';
  if (digits.startsWith('+')) return digits;
  if (digits.startsWith('256')) return `+${digits}`;
  if (digits.startsWith('0')) return `+256${digits.slice(1)}`;
  return `+256${digits}`;
};

const sendViaTwilio = async (to, body, isWhatsApp = false) => {
  const sid = process.env.TWILIO_ACCOUNT_SID;
  const token = process.env.TWILIO_AUTH_TOKEN;
  const from = isWhatsApp ? process.env.TWILIO_WHATSAPP_FROM : process.env.TWILIO_PHONE;
  if (!sid || !token || !from || !to) return 'queued';

  const auth = Buffer.from(`${sid}:${token}`).toString('base64');
  const params = new URLSearchParams({
    To: isWhatsApp ? `whatsapp:${to}` : to,
    From: isWhatsApp && !from.startsWith('whatsapp:') ? `whatsapp:${from}` : from,
    Body: body
  });

  const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${auth}`,
      'Content-Type': 'application/x-www-form-urlencoded'
    },
    body: params.toString()
  });

  return res.ok ? 'sent' : 'failed';
};

const sendViaAfricasTalking = async (to, message) => {
  const apiKey = process.env.AT_API_KEY;
  const username = process.env.AT_USERNAME;
  if (!apiKey || !username || !to) return null;

  const params = new URLSearchParams({ username, to, message });
  if (process.env.AT_SENDER_ID) {
    params.set('from', process.env.AT_SENDER_ID);
  }

  const baseUrl = username === 'sandbox'
    ? 'https://api.sandbox.africastalking.com/version1/messaging'
    : 'https://api.africastalking.com/version1/messaging';

  const res = await fetch(baseUrl, {
    method: 'POST',
    headers: {
      apiKey,
      Accept: 'application/json',
      'Content-Type': 'application/x-www-form-urlencoded'
    },
    body: params.toString()
  });

  return res.ok ? 'sent' : 'failed';
};

export const dispatchNotification = async ({
  recipientId,
  recipientName = '',
  recipientPhone = '',
  type = 'System',
  title,
  message,
  dedupeKey = ''
}) => {
  if (!recipientId || !title || !message) return null;

  if (dedupeKey) {
    const existing = await Notification.findOne({ recipientId: String(recipientId), dedupeKey });
    if (existing) return existing;
  }

  const formattedPhone = formatUgandaPhone(recipientPhone);
  const waDigits = formattedPhone.replace(/^\+/, '');
  const whatsappLink = waDigits
    ? `https://wa.me/${waDigits}?text=${encodeURIComponent(`${title}\n${message}`)}`
    : '';

  let smsStatus = formattedPhone ? 'queued' : 'skipped';
  let whatsappStatus = formattedPhone ? 'queued' : 'skipped';

  if (formattedPhone) {
    try {
      const atResult = await sendViaAfricasTalking(formattedPhone, `${title}: ${message}`);
      if (atResult) {
        smsStatus = atResult;
      } else {
        smsStatus = await sendViaTwilio(formattedPhone, `${title}: ${message}`, false);
      }
      whatsappStatus = await sendViaTwilio(formattedPhone, `${title}: ${message}`, true);
    } catch {
      smsStatus = 'failed';
    }
  }

  const doc = new Notification({
    recipientId: String(recipientId),
    recipientName,
    recipientPhone: formattedPhone,
    type,
    title,
    message,
    dedupeKey,
    channels: {
      inApp: true,
      sms: smsStatus,
      whatsapp: whatsappStatus,
      push: 'sent'
    },
    whatsappLink
  });

  await doc.save();
  return doc;
};

export const runDueReminders = async ({ includeSavingsReminder = false } = {}) => {
  const now = new Date();
  const created = [];

  const activeLoans = await Loan.find({ status: 'Active' });
  const members = await Member.find();
  const memberMap = new Map(members.map((m) => [String(m._id), m]));

  for (const loan of activeLoans) {
    const penalized = applyAutomatedPenalties(loan, now);
    if (penalized) {
      await loan.save();
    }

    const member = memberMap.get(String(loan.memberId));
    if (!member) continue;

    const summary = computeLoanSummary(loan, now);
    if (summary.remainingBalance <= 0) continue;

    const dueDateObj = new Date(`${summary.nextDueDate}T00:00:00.000Z`);
    const daysUntilDue = Math.ceil((dueDateObj.getTime() - now.getTime()) / 86400000);

    if (daysUntilDue >= 0 && daysUntilDue <= 3) {
      const notif = await dispatchNotification({
        recipientId: String(member._id),
        recipientName: member.name,
        recipientPhone: member.phoneNumber,
        type: 'InstallmentReminder',
        title: 'Upcoming Loan Installment Reminder',
        message: `Dear ${member.name}, your loan installment of UGX ${summary.installmentAmount.toLocaleString()} is due on ${summary.nextDueDate} (${daysUntilDue === 0 ? 'today' : `in ${daysUntilDue} day(s)`}). Current balance: UGX ${summary.remainingBalance.toLocaleString()}.`,
        dedupeKey: `installment-${loan._id}-${summary.nextDueDate}`
      });
      if (notif) created.push(notif);
    } else if (summary.daysOverdue > 0) {
      const monthKey = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
      const notif = await dispatchNotification({
        recipientId: String(member._id),
        recipientName: member.name,
        recipientPhone: member.phoneNumber,
        type: 'InstallmentReminder',
        title: 'Overdue Loan Installment Notice',
        message: `Dear ${member.name}, your loan installment due ${summary.nextDueDate} is ${summary.daysOverdue} day(s) overdue. Penalties accrued: UGX ${summary.totalPenalties.toLocaleString()}. Total balance: UGX ${summary.remainingBalance.toLocaleString()}.`,
        dedupeKey: `overdue-${loan._id}-${monthKey}`
      });
      if (notif) created.push(notif);
    }
  }

  // Monthly savings reminder in the last 5 days of the month or when manually triggered
  const daysInMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 0)).getUTCDate();
  if (includeSavingsReminder || now.getUTCDate() >= daysInMonth - 4) {
    const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    const monthKey = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
    const thisMonthDeposits = await Savings.find({ date: { $gte: monthStart } });
    const depositedMemberIds = new Set(thisMonthDeposits.map((s) => String(s.memberId)));

    for (const member of members) {
      if (member.role === 'Admin') continue;
      if ((member.membershipStatus || 'Approved') !== 'Approved') continue;
      if (depositedMemberIds.has(String(member._id))) continue;

      const notif = await dispatchNotification({
        recipientId: String(member._id),
        recipientName: member.name,
        recipientPhone: member.phoneNumber,
        type: 'SavingsReminder',
        title: 'Monthly Savings Reminder',
        message: `Hello ${member.name}, friendly reminder to submit your ${monthKey} J&J Family SACCO savings deposit before month end.`,
        dedupeKey: `savings-${member._id}-${monthKey}`
      });
      if (notif) created.push(notif);
    }
  }

  return created.length;
};

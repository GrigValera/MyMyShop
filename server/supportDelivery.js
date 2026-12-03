import { spawn } from 'node:child_process';

const destination = 'mymyshop@hopmail.ru';

function sendViaSmtp(config, email, message) {
  const sender = config.supportSender;
  const smtpUrl = new URL(config.supportSmtpUrl);
  const mailbox = /^[^\s<>,:;@]+@[^\s<>,:;@]+$/;
  if (smtpUrl.protocol !== 'smtps:' || smtpUrl.username || smtpUrl.password || !mailbox.test(sender) || !mailbox.test(email)) {
    throw new Error('Invalid support mail settings');
  }
  const content = [
    'From: MyMyShop <' + sender + '>',
    'To: ' + destination,
    'Reply-To: ' + email,
    'Subject: MyMyShop support',
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=utf-8',
    'Content-Transfer-Encoding: base64',
    '',
    Buffer.from(message, 'utf8').toString('base64').match(/.{1,76}/g).join('\r\n'),
    '',
  ].join('\r\n');

  return new Promise((resolve, reject) => {
    const process = spawn('curl', [
      '--silent', '--show-error', '--max-time', '8', '--connect-timeout', '4',
      '--url', smtpUrl.href, '--mail-from', sender, '--mail-rcpt', destination, '--upload-file', '-',
    ], { stdio: ['pipe', 'ignore', 'ignore'], windowsHide: true });
    process.on('error', reject);
    process.on('close', code => resolve(code === 0));
    process.stdin.on('error', reject);
    process.stdin.end(content);
  });
}

export async function sendSupportMessage(config, { email, message }) {
  if (!config.supportSender) return false;
  if (config.supportSmtpUrl) return sendViaSmtp(config, email, message);
  if (!config.supportMailKey) return false;

  const result = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + config.supportMailKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: config.supportSender,
      to: [destination],
      reply_to: email,
      subject: 'MyMyShop — обращение с сайта',
      text: message,
    }),
    signal: AbortSignal.timeout(8000),
  });
  return result.ok;
}

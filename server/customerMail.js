export async function sendCustomerMail(config, { email, subject, message, idempotencyKey }) {
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: 'Bearer ' + config.customerMailKey,
      'Content-Type': 'application/json',
      ...(idempotencyKey && { 'Idempotency-Key': idempotencyKey }),
    },
    body: JSON.stringify({ from: config.customerSender, to: [email], subject, text: message }),
    signal: AbortSignal.timeout(8000),
  });
  return response.ok;
}

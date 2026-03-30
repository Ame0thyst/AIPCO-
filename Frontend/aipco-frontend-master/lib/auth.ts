import crypto from 'crypto';

const TOKEN_SECRET = process.env.TOKEN_SECRET || crypto.randomBytes(32).toString('hex');

export function generateToken(): string {
  const payload = `${Date.now()}.${crypto.randomBytes(16).toString('hex')}`;
  const hmac = crypto.createHmac('sha256', TOKEN_SECRET).update(payload).digest('hex');
  return `${payload}.${hmac}`;
}

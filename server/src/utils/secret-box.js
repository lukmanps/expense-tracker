import crypto from 'node:crypto';

// AES-256-GCM for small secrets stored in the database (statement PDF passwords).
// Uses STATEMENT_PASSWORD_KEY, falling back to the Gmail token key so one secret covers both.
function key() {
  const raw = process.env.STATEMENT_PASSWORD_KEY || process.env.GMAIL_TOKEN_ENCRYPTION_KEY;
  if (!raw) {
    throw Object.assign(new Error('Saving passwords needs STATEMENT_PASSWORD_KEY (or GMAIL_TOKEN_ENCRYPTION_KEY) set on the server'), { statusCode: 503 });
  }
  return crypto.createHash('sha256').update(`statement-password:${raw}`).digest();
}

export function sealSecret(plain) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key(), iv);
  const data = Buffer.concat([cipher.update(String(plain), 'utf8'), cipher.final()]);
  return `${iv.toString('hex')}:${cipher.getAuthTag().toString('hex')}:${data.toString('hex')}`;
}

/** Returns null (never throws) when the value can't be decrypted, e.g. after the key changed. */
export function openSecret(sealed) {
  try {
    const [iv, tag, data] = String(sealed).split(':');
    const decipher = crypto.createDecipheriv('aes-256-gcm', key(), Buffer.from(iv, 'hex'));
    decipher.setAuthTag(Buffer.from(tag, 'hex'));
    return Buffer.concat([decipher.update(Buffer.from(data, 'hex')), decipher.final()]).toString('utf8');
  } catch {
    return null;
  }
}

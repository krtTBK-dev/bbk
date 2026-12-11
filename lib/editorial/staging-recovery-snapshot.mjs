import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';

const FORMAT = 'BBK_STAGING_RECOVERY';
const VERSION = 1;
const ALGORITHM = 'aes-256-gcm';

function deriveKey(keyMaterial) {
  if (typeof keyMaterial !== 'string' || keyMaterial.trim().length < 32) {
    throw new Error('A high-entropy staging recovery key is required.');
  }
  return createHash('sha256')
    .update('bbk-staging-recovery:v1\0', 'utf8')
    .update(keyMaterial, 'utf8')
    .digest();
}

function isCanonicalBase64(value) {
  if (typeof value !== 'string' || value.length === 0) return false;
  return Buffer.from(value, 'base64').toString('base64') === value;
}

export function encryptRecoverySnapshot(snapshot, keyMaterial) {
  const key = deriveKey(keyMaterial);
  const iv = randomBytes(12);
  const cipher = createCipheriv(ALGORITHM, key, iv);
  const plaintext = Buffer.from(JSON.stringify(snapshot), 'utf8');
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);

  return JSON.stringify({
    format: FORMAT,
    version: VERSION,
    algorithm: ALGORITHM,
    iv: iv.toString('base64'),
    authTag: cipher.getAuthTag().toString('base64'),
    ciphertext: ciphertext.toString('base64'),
  });
}

export function decryptRecoverySnapshot(serialized, keyMaterial) {
  const key = deriveKey(keyMaterial);
  let envelope;
  try {
    envelope = JSON.parse(serialized);
  } catch {
    throw new Error('The encrypted staging recovery snapshot is not valid JSON.');
  }

  if (!envelope || envelope.format !== FORMAT || envelope.version !== VERSION
      || envelope.algorithm !== ALGORITHM || !isCanonicalBase64(envelope.iv)
      || !isCanonicalBase64(envelope.authTag) || !isCanonicalBase64(envelope.ciphertext)) {
    throw new Error('The encrypted staging recovery snapshot has an invalid envelope.');
  }

  const iv = Buffer.from(envelope.iv, 'base64');
  const authTag = Buffer.from(envelope.authTag, 'base64');
  const ciphertext = Buffer.from(envelope.ciphertext, 'base64');
  if (iv.length !== 12 || authTag.length !== 16 || ciphertext.length === 0) {
    throw new Error('The encrypted staging recovery snapshot has invalid cryptographic fields.');
  }

  try {
    const decipher = createDecipheriv(ALGORITHM, key, iv);
    decipher.setAuthTag(authTag);
    const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    return JSON.parse(plaintext.toString('utf8'));
  } catch {
    throw new Error('The staging recovery snapshot failed authentication; the key may differ or the file may have been modified.');
  }
}

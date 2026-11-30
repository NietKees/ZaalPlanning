import { createCipheriv, pbkdf2Sync, randomBytes } from 'node:crypto';

const FORMAT = 'zaalplanner-encrypted-schedule';
const VERSION = 1;
const ITERATIONS = 310_000;
const SALT_BYTES = 16;
const IV_BYTES = 12;
const KEY_BYTES = 32;
const MIN_PASSWORD_LENGTH = 12;

export function encryptPublicSchedule(schedule: string, password: string): string {
    if (password.length < MIN_PASSWORD_LENGTH) {
        throw new Error(`The shared password must be at least ${MIN_PASSWORD_LENGTH} characters.`);
    }

    const salt = randomBytes(SALT_BYTES);
    const iv = randomBytes(IV_BYTES);
    const key = pbkdf2Sync(password, salt, ITERATIONS, KEY_BYTES, 'sha256');
    const cipher = createCipheriv('aes-256-gcm', key, iv);
    const ciphertext = Buffer.concat([cipher.update(schedule, 'utf8'), cipher.final(), cipher.getAuthTag()]);

    return JSON.stringify({
        format: FORMAT,
        version: VERSION,
        kdf: 'PBKDF2-SHA-256',
        iterations: ITERATIONS,
        cipher: 'AES-256-GCM',
        salt: salt.toString('base64'),
        iv: iv.toString('base64'),
        ciphertext: ciphertext.toString('base64')
    }, null, 2) + '\n';
}

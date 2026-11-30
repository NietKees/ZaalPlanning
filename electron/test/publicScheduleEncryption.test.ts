import { webcrypto } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { encryptPublicSchedule } from '../backend/publicScheduleEncryption';

const password = 'a-long-shared-passphrase-2026';
const schedule = JSON.stringify({
    schemaVersion: 1,
    events: [{ title: 'Private event title', venue: 'Main hall' }],
    venues: [{ name: 'Main hall', color: '#123456' }]
});

async function decryptWithWebCrypto(envelopeText: string, passphrase: string): Promise<string> {
    const envelope = JSON.parse(envelopeText);
    const decode = (value: string) => Uint8Array.from(Buffer.from(value, 'base64'));
    const material = await webcrypto.subtle.importKey(
        'raw',
        new TextEncoder().encode(passphrase),
        'PBKDF2',
        false,
        ['deriveKey']
    );
    const key = await webcrypto.subtle.deriveKey(
        {
            name: 'PBKDF2',
            salt: decode(envelope.salt),
            iterations: envelope.iterations,
            hash: 'SHA-256'
        },
        material,
        { name: 'AES-GCM', length: 256 },
        false,
        ['decrypt']
    );
    const plaintext = await webcrypto.subtle.decrypt(
        { name: 'AES-GCM', iv: decode(envelope.iv), tagLength: 128 },
        key,
        decode(envelope.ciphertext)
    );
    return new TextDecoder().decode(plaintext);
}

describe('public schedule encryption', () => {
    it('encrypts schedule contents in a browser-compatible authenticated envelope', async () => {
        const encrypted = encryptPublicSchedule(schedule, password);
        const envelope = JSON.parse(encrypted);

        expect(envelope).toMatchObject({
            format: 'zaalplanner-encrypted-schedule',
            version: 1,
            kdf: 'PBKDF2-SHA-256',
            iterations: 310000,
            cipher: 'AES-256-GCM'
        });
        expect(encrypted).not.toContain('Private event title');
        expect(await decryptWithWebCrypto(encrypted, password)).toBe(schedule);
    });

    it('uses a fresh salt and IV for each publication', () => {
        const first = JSON.parse(encryptPublicSchedule(schedule, password));
        const second = JSON.parse(encryptPublicSchedule(schedule, password));
        expect(first.salt).not.toBe(second.salt);
        expect(first.iv).not.toBe(second.iv);
    });

    it('rejects passwords shorter than twelve characters', () => {
        expect(() => encryptPublicSchedule(schedule, 'too-short')).toThrow(
            'The shared password must be at least 12 characters.'
        );
    });

    it('authenticates encrypted data and rejects a different password', async () => {
        const encrypted = encryptPublicSchedule(schedule, password);
        await expect(decryptWithWebCrypto(encrypted, 'another-long-password')).rejects.toThrow();
    });
});

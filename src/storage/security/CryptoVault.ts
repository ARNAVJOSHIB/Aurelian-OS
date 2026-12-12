// src/storage/security/CryptoVault.ts
//
// Zero-dependency AES-256-GCM encryption utility for local backups and secrets (ADR-002, ARCH-001).

import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'node:crypto';

export class VaultIntegrityError extends Error {
    constructor(message: string) {
        super(message);
        this.name = 'VaultIntegrityError';
    }
}

export interface EncryptedEnvelope {
    readonly format: 'aurelian-aes-256-gcm-v1';
    readonly saltHex: string;
    readonly ivHex: string;
    readonly tagHex: string;
    readonly ciphertextBase64: string;
}

const KEY_LEN = 32;
const SALT_LEN = 16;
const IV_LEN = 12;

export function encryptString(plaintext: string, passphrase: string): EncryptedEnvelope {
    if (typeof passphrase !== 'string' || passphrase.length < 8) {
        throw new Error('Passphrase must be at least 8 characters long.');
    }

    const salt = randomBytes(SALT_LEN);
    const iv = randomBytes(IV_LEN);
    const key = scryptSync(passphrase, salt, KEY_LEN, { N: 16384, r: 8, p: 1 });

    const cipher = createCipheriv('aes-256-gcm', key, iv);
    const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();

    return {
        format: 'aurelian-aes-256-gcm-v1',
        saltHex: salt.toString('hex'),
        ivHex: iv.toString('hex'),
        tagHex: tag.toString('hex'),
        ciphertextBase64: encrypted.toString('base64')
    };
}

export function decryptString(envelope: EncryptedEnvelope, passphrase: string): string {
    if (envelope?.format !== 'aurelian-aes-256-gcm-v1') {
        throw new VaultIntegrityError('Unsupported encrypted envelope format.');
    }

    try {
        const salt = Buffer.from(envelope.saltHex, 'hex');
        const iv = Buffer.from(envelope.ivHex, 'hex');
        const tag = Buffer.from(envelope.tagHex, 'hex');
        const ciphertext = Buffer.from(envelope.ciphertextBase64, 'base64');

        const key = scryptSync(passphrase, salt, KEY_LEN, { N: 16384, r: 8, p: 1 });
        const decipher = createDecipheriv('aes-256-gcm', key, iv);
        decipher.setAuthTag(tag);

        const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
        return decrypted.toString('utf8');
    } catch {
        throw new VaultIntegrityError('Decryption failed: invalid passphrase or tampered envelope.');
    }
}

import { pbkdf2Async } from "@noble/hashes/pbkdf2.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, hexToBytes } from "@noble/hashes/utils.js";
import { decode, encode } from "@stablelib/utf8";
import { AESEncryptionKey, AESSealedData, aesDecryptAsync, aesEncryptAsync, getRandomBytesAsync } from "expo-crypto";
import type { BackupCipher } from "./backup";

export async function financeBackupCipher(passphrase: string, savedSalt?: string): Promise<BackupCipher> {
  const salt = savedSalt ? hexToBytes(savedSalt) : await getRandomBytesAsync(16);
  // Preserve TextEncoder's treatment of unpaired surrogates for existing backups.
  const passphraseBytes = encode(passphrase.replace(/[\uD800-\uDFFF]/gu, "\uFFFD"));
  const derived = await pbkdf2Async(sha256, passphraseBytes, salt, { c: 600000, dkLen: 32 });
  passphraseBytes.fill(0);
  const key = await AESEncryptionKey.import(derived);
  derived.fill(0);

  return {
    salt: bytesToHex(salt),
    async encrypt(plaintext) {
      const sealed = await aesEncryptAsync(encode(plaintext), key);
      return sealed.combined("base64");
    },
    async decrypt(ciphertext) {
      const plain = await aesDecryptAsync(AESSealedData.fromCombined(ciphertext), key);
      return decode(plain);
    },
  };
}

import { pbkdf2Async } from "@noble/hashes/pbkdf2.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, hexToBytes } from "@noble/hashes/utils.js";
import { AESEncryptionKey, AESSealedData, aesDecryptAsync, aesEncryptAsync, getRandomBytesAsync } from "expo-crypto";
import type { BackupCipher } from "./backup";

export async function financeBackupCipher(passphrase: string, savedSalt?: string): Promise<BackupCipher> {
  const salt = savedSalt ? hexToBytes(savedSalt) : await getRandomBytesAsync(16);
  const encoder = new TextEncoder();
  const derived = await pbkdf2Async(sha256, encoder.encode(passphrase), salt, { c: 600000, dkLen: 32 });
  const key = await AESEncryptionKey.import(derived);
  derived.fill(0);

  return {
    salt: bytesToHex(salt),
    async encrypt(plaintext) {
      const sealed = await aesEncryptAsync(encoder.encode(plaintext), key);
      return sealed.combined("base64");
    },
    async decrypt(ciphertext) {
      const plain = await aesDecryptAsync(AESSealedData.fromCombined(ciphertext), key);
      return new TextDecoder().decode(plain);
    },
  };
}

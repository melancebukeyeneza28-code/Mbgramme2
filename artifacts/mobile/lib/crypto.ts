import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Crypto from "expo-crypto";
import nacl from "tweetnacl";
import naclUtil from "tweetnacl-util";

// TweetNaCl requires a cryptographically secure random source for keys and nonces.
function ensurePRNG() {
  nacl.setPRNG((x: Uint8Array, n: number) => {
    x.set(Crypto.getRandomBytes(n));
  });
}
ensurePRNG();

const KEYS_KEY = "mbgramme_e2ee_keys";

export interface KeyPairB64 {
  publicKey: string;
  secretKey: string;
}

export async function getOrCreateKeypair(): Promise<KeyPairB64> {
  const stored = await AsyncStorage.getItem(KEYS_KEY);
  if (stored) {
    try {
      return JSON.parse(stored) as KeyPairB64;
    } catch {
      // fall through
    }
  }
  const kp = nacl.box.keyPair();
  const out: KeyPairB64 = {
    publicKey: naclUtil.encodeBase64(kp.publicKey),
    secretKey: naclUtil.encodeBase64(kp.secretKey),
  };
  await AsyncStorage.setItem(KEYS_KEY, JSON.stringify(out));
  return out;
}

export function encryptMessage(
  plaintext: string,
  recipientPublicKeyB64: string,
  senderSecretKeyB64: string
): { ciphertext: string; nonce: string } {
  const nonce = nacl.randomBytes(nacl.box.nonceLength);
  const message = naclUtil.decodeUTF8(plaintext);
  const recipientPub = naclUtil.decodeBase64(recipientPublicKeyB64);
  const senderSec = naclUtil.decodeBase64(senderSecretKeyB64);
  const box = nacl.box(message, nonce, recipientPub, senderSec);
  return {
    ciphertext: naclUtil.encodeBase64(box),
    nonce: naclUtil.encodeBase64(nonce),
  };
}

export function decryptMessage(
  ciphertextB64: string,
  nonceB64: string,
  senderPublicKeyB64: string,
  recipientSecretKeyB64: string
): string | null {
  try {
    const box = naclUtil.decodeBase64(ciphertextB64);
    const nonce = naclUtil.decodeBase64(nonceB64);
    const senderPub = naclUtil.decodeBase64(senderPublicKeyB64);
    const recipientSec = naclUtil.decodeBase64(recipientSecretKeyB64);
    const opened = nacl.box.open(box, nonce, senderPub, recipientSec);
    if (!opened) return null;
    return naclUtil.encodeUTF8(opened);
  } catch {
    return null;
  }
}

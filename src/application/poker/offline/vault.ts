import { offlineOwnerKey, type Vault } from "./model";

const database = "pokeriq-offline-v1";
const table = "vaults";
const encoder = new TextEncoder();
type Envelope = {
  owner: string;
  version: number;
  salt: Uint8Array<ArrayBuffer>;
  iv: Uint8Array<ArrayBuffer>;
  cipher: ArrayBuffer;
};
export type Unlocked = { key: CryptoKey; row: Envelope; value: Vault };
const changed =
  "This offline vault changed in another tab. Lock and reopen it before continuing.";

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(database, 1);
    request.onupgradeneeded = () =>
      request.result.createObjectStore(table, { keyPath: "owner" });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(new Error("Offline storage is unavailable in this browser."));
    request.onblocked = () =>
      reject(new Error("Close other PokerIQ tabs and retry offline setup."));
  });
}
export async function envelope(owner: string): Promise<Envelope | undefined> {
  const db = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const request = db.transaction(table).objectStore(table).get(owner);
      request.onsuccess = () => resolve(request.result as Envelope | undefined);
      request.onerror = () =>
        reject(new Error("The offline vault could not be opened."));
    });
  } finally {
    db.close();
  }
}
async function write(
  owner: string,
  expected: number | null,
  row: Envelope | null,
) {
  const db = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction(table, "readwrite");
      const records = transaction.objectStore(table);
      const read = records.get(owner);
      let conflict = false;
      read.onsuccess = () => {
        const current = read.result as Envelope | undefined;
        if ((current?.version ?? null) !== expected) {
          conflict = true;
          transaction.abort();
        } else if (row) records.put(row);
        else records.delete(owner);
      };
      transaction.oncomplete = () => resolve();
      transaction.onabort = () =>
        reject(
          new Error(
            conflict
              ? changed
              : "The offline vault write failed. Keep this tab open and retry.",
          ),
        );
      transaction.onerror = () =>
        reject(
          new Error(
            "The offline vault write failed. Keep this tab open and retry.",
          ),
        );
    });
  } finally {
    db.close();
  }
}
async function derive(passphrase: string, salt: Uint8Array<ArrayBuffer>) {
  const material = await crypto.subtle.importKey(
    "raw",
    encoder.encode(passphrase),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt, iterations: 600000, hash: "SHA-256" },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}
const authentic = (owner: string, version: number) =>
  encoder.encode(database + ":" + owner + ":" + version);
async function seal(
  owner: string,
  version: number,
  salt: Uint8Array<ArrayBuffer>,
  key: CryptoKey,
  value: Vault,
): Promise<Envelope> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  return {
    owner,
    version,
    salt,
    iv,
    cipher: await crypto.subtle.encrypt(
      { name: "AES-GCM", iv, additionalData: authentic(owner, version) },
      key,
      encoder.encode(JSON.stringify(value)),
    ),
  };
}
export async function createVault(
  owner: string,
  passphrase: string,
  value: Vault,
): Promise<Unlocked> {
  if (passphrase.length < 10 || passphrase.length > 128)
    throw new Error("Choose an offline passphrase of 10 to 128 characters.");
  const salt = crypto.getRandomValues(new Uint8Array(16)),
    key = await derive(passphrase, salt);
  const row = await seal(owner, 1, salt, key, value);
  await write(owner, null, row);
  return { row, key, value };
}
export async function unlockVault(
  owner: string,
  passphrase: string,
): Promise<Unlocked> {
  if (passphrase.length < 10 || passphrase.length > 128)
    throw new Error("Check the offline passphrase.");
  const row = await envelope(owner);
  if (!row)
    throw new Error(
      "Set up offline logging from an active session while signed in.",
    );
  const key = await derive(passphrase, row.salt);
  try {
    const raw = await crypto.subtle.decrypt(
      {
        name: "AES-GCM",
        iv: row.iv,
        additionalData: authentic(owner, row.version),
      },
      key,
      row.cipher,
    );
    const value = JSON.parse(
      new TextDecoder("utf-8", { fatal: true }).decode(raw),
    ) as Vault;
    if (value.schema !== 1) throw new Error("Unsupported vault");
    return { row, key, value };
  } catch {
    throw new Error("The offline passphrase did not unlock this vault.");
  }
}
export async function persistVault(
  unlocked: Unlocked,
  value: Vault,
): Promise<Unlocked> {
  const { row, key } = unlocked;
  const updated = await seal(row.owner, row.version + 1, row.salt, key, value);
  await write(row.owner, row.version, updated);
  return { row: updated, key, value };
}
export async function forgetVault(unlocked: Unlocked) {
  await write(unlocked.row.owner, unlocked.row.version, null);
}
export function visibleOwner(): string | null {
  try {
    const value = localStorage.getItem(offlineOwnerKey);
    return value && /^[a-f0-9-]{36}$/.test(value) ? value : null;
  } catch {
    return null;
  }
}
export function bindOwner(owner: string | null) {
  try {
    if (owner) localStorage.setItem(offlineOwnerKey, owner);
    else localStorage.removeItem(offlineOwnerKey);
  } catch {
    /* Offline setup reports blocked browser storage. */
  }
}

/* KOUMA MLS Web Worker.
 * Toutes les clés et opérations MLS restent dans ce Worker.
 * Les snapshots sont chiffrés avec WebCrypto avant toute écriture OPFS.
 * Ce Worker ne doit être activé qu'après génération de /wasm/kouma_mls.js
 * et /wasm/kouma_mls_bg.wasm par wasm-pack.
 */
const SNAPSHOT_MAGIC = new TextEncoder().encode("KMLSENC1");
const SNAPSHOT_HEADER_BYTES = 20;
const KEY_DB_NAME = "kouma-mls-keys-v1";
const KEY_STORE_NAME = "account-keys";
const MAX_ENCRYPTED_SNAPSHOT_BYTES = 32 * 1024 * 1024 + 64;
const encoder = new TextEncoder();

let wasmModulePromise;
let activeEngine = null;
let activeIdentity = null;
let activeFileHandle = null;
let activeCryptoKey = null;
let releaseActiveLock = null;
let activeLockTask = null;
let queue = Promise.resolve();

function bytesEqual(left, right) {
  if (left.length !== right.length) return false;
  for (let i = 0; i < left.length; i += 1) {
    if (left[i] !== right[i]) return false;
  }
  return true;
}

async function accountFingerprint(identity) {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(identity));
  return Array.from(new Uint8Array(digest), (value) => value.toString(16).padStart(2, "0")).join("");
}

async function loadWasmModule() {
  if (!wasmModulePromise) {
    wasmModulePromise = (async () => {
      const moduleUrl = new URL("/wasm/kouma_mls.js", self.location.origin);
      const wasmUrl = new URL("/wasm/kouma_mls_bg.wasm", self.location.origin);
      const module = await import(moduleUrl.href);
      await module.default(wasmUrl);
      return module;
    })();
  }
  return wasmModulePromise;
}

function openKeyDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(KEY_DB_NAME, 1);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(KEY_STORE_NAME)) {
        database.createObjectStore(KEY_STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("Ouverture du coffre de clés MLS impossible."));
    request.onblocked = () => reject(new Error("Le coffre de clés MLS est bloqué par un autre onglet."));
  });
}

function transactionCompletion(transaction) {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error || new Error("Écriture du coffre MLS impossible."));
    transaction.onabort = () => reject(transaction.error || new Error("Transaction du coffre MLS annulée."));
  });
}

async function getOrCreateCryptoKey(fingerprint, snapshotExists) {
  const database = await openKeyDatabase();
  try {
    const readTransaction = database.transaction(KEY_STORE_NAME, "readonly");
    const readDone = transactionCompletion(readTransaction);
    const existing = await new Promise((resolve, reject) => {
      const request = readTransaction.objectStore(KEY_STORE_NAME).get(fingerprint);
      request.onsuccess = () => resolve(request.result || null);
      request.onerror = () => reject(request.error || new Error("Lecture de la clé MLS impossible."));
    });
    await readDone;
    if (existing) return existing;
    if (snapshotExists) {
      throw new Error("Le snapshot MLS existe mais sa clé locale est absente. Restauration refusée.");
    }

    const generated = await crypto.subtle.generateKey(
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt", "decrypt"]
    );
    const writeTransaction = database.transaction(KEY_STORE_NAME, "readwrite");
    const writeDone = transactionCompletion(writeTransaction);
    writeTransaction.objectStore(KEY_STORE_NAME).put(generated, fingerprint);
    await writeDone;
    return generated;
  } finally {
    database.close();
  }
}

function buildAdditionalData(identity) {
  return encoder.encode("KOUMA-MLS-SNAPSHOT-v1:" + identity);
}

async function readSnapshot(fileHandle, identity, key) {
  const file = await fileHandle.getFile();
  if (file.size === 0) return null;
  if (file.size < SNAPSHOT_HEADER_BYTES + 16 || file.size > MAX_ENCRYPTED_SNAPSHOT_BYTES) {
    throw new Error("Taille du snapshot MLS invalide. Restauration refusée.");
  }

  const encryptedFile = new Uint8Array(await file.arrayBuffer());
  try {
    if (!bytesEqual(encryptedFile.subarray(0, 8), SNAPSHOT_MAGIC)) {
      throw new Error("Format de snapshot MLS inconnu. Restauration refusée.");
    }
    const iv = encryptedFile.slice(8, SNAPSHOT_HEADER_BYTES);
    const ciphertext = encryptedFile.slice(SNAPSHOT_HEADER_BYTES);
    const plaintext = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv, additionalData: buildAdditionalData(identity), tagLength: 128 },
      key,
      ciphertext
    );
    return new Uint8Array(plaintext);
  } catch (error) {
    if (error && error.message && error.message.includes("Format de snapshot")) throw error;
    throw new Error("Authentification du snapshot MLS refusée. Les données n'ont pas été remplacées.");
  } finally {
    encryptedFile.fill(0);
  }
}

async function writeEncryptedSnapshot(engine, fileHandle, identity, key) {
  const exported = engine.export_snapshot();
  const plaintext = new Uint8Array(exported);
  let encrypted;
  try {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    encrypted = new Uint8Array(await crypto.subtle.encrypt(
      { name: "AES-GCM", iv, additionalData: buildAdditionalData(identity), tagLength: 128 },
      key,
      plaintext
    ));
    const output = new Uint8Array(SNAPSHOT_HEADER_BYTES + encrypted.length);
    output.set(SNAPSHOT_MAGIC, 0);
    output.set(iv, 8);
    output.set(encrypted, SNAPSHOT_HEADER_BYTES);

    const writable = await fileHandle.createWritable({ keepExistingData: false });
    try {
      await writable.write(output);
      await writable.close();
    } catch (error) {
      try { await writable.abort(); } catch { /* fermeture déjà effectuée */ }
      throw error;
    } finally {
      output.fill(0);
    }
  } finally {
    plaintext.fill(0);
    if (exported && typeof exported.fill === "function") exported.fill(0);
    if (encrypted) encrypted.fill(0);
  }
}

async function acquireAccountLock(fingerprint) {
  if (!navigator.locks || typeof navigator.locks.request !== "function") {
    throw new Error("Le verrou multi-onglets du navigateur est indisponible. Session MLS refusée.");
  }

  let announceAcquired;
  let release;
  const acquired = new Promise((resolve) => { announceAcquired = resolve; });
  const released = new Promise((resolve) => { release = resolve; });
  const lockName = "kouma-mls-account-" + fingerprint;

  activeLockTask = navigator.locks.request(lockName, { mode: "exclusive" }, async (lock) => {
    if (!lock) throw new Error("Une autre session KOUMA utilise déjà ce compte.");
    announceAcquired();
    await released;
  });
  activeLockTask.catch(() => {});
  await Promise.race([
    acquired,
    activeLockTask.then(() => { throw new Error("Le verrou MLS a été libéré prématurément."); })
  ]);
  releaseActiveLock = release;
}

async function closeSession() {
  const engine = activeEngine;
  activeEngine = null;
  activeIdentity = null;
  activeFileHandle = null;
  activeCryptoKey = null;

  if (engine && typeof engine.free === "function") engine.free();
  if (releaseActiveLock) {
    releaseActiveLock();
    releaseActiveLock = null;
  }
  if (activeLockTask) {
    try { await activeLockTask; } catch { /* libération attendue */ }
    activeLockTask = null;
  }
}

async function openSession(identity) {
  if (typeof identity !== "string" || identity.length < 1 || identity.length > 256) {
    throw new Error("Identifiant de compte KOUMA invalide.");
  }
  await closeSession();

  const fingerprint = await accountFingerprint(identity);
  await acquireAccountLock(fingerprint);

  try {
    if (!navigator.storage || typeof navigator.storage.getDirectory !== "function") {
      throw new Error("Le stockage OPFS de ce navigateur n'est pas disponible.");
    }
    const root = await navigator.storage.getDirectory();
    const fileName = "account-" + fingerprint + ".mls.enc";
    let fileHandle;
    let snapshotExists = false;

    try {
      fileHandle = await root.getFileHandle(fileName, { create: false });
      const file = await fileHandle.getFile();
      snapshotExists = file.size > 0;
    } catch (error) {
      if (!error || error.name !== "NotFoundError") throw error;
      fileHandle = await root.getFileHandle(fileName, { create: true });
    }

    const cryptoKey = await getOrCreateCryptoKey(fingerprint, snapshotExists);
    const module = await loadWasmModule();
    let engine;
    const snapshot = snapshotExists ? await readSnapshot(fileHandle, identity, cryptoKey) : null;
    try {
      engine = snapshot
        ? module.WasmMlsEngine.restore(identity, snapshot)
        : new module.WasmMlsEngine(identity);
    } finally {
      if (snapshot) snapshot.fill(0);
    }

    activeEngine = engine;
    activeIdentity = identity;
    activeFileHandle = fileHandle;
    activeCryptoKey = cryptoKey;

    // Crée immédiatement un snapshot chiffré pour rendre persistante la nouvelle identité.
    await writeEncryptedSnapshot(engine, fileHandle, identity, cryptoKey);
    return { ciphersuite: engine.ciphersuite_name(), restored: snapshotExists };
  } catch (error) {
    await closeSession();
    throw error;
  }
}

async function runCommand(message) {
  if (message.type === "open") {
    return openSession(message.identity);
  }
  if (message.type === "close") {
    await closeSession();
    return { closed: true };
  }
  if (!activeEngine || !activeIdentity || !activeFileHandle || !activeCryptoKey) {
    throw new Error("Aucune session MLS persistante n'est ouverte.");
  }

  let result;
  let changedState = false;
  switch (message.type) {
    case "createKeyPackage":
      result = activeEngine.create_key_package();
      changedState = true;
      break;
    case "createGroup":
      result = activeEngine.create_group();
      changedState = true;
      break;
    case "loadGroup":
      activeEngine.load_group(message.groupId);
      result = true;
      break;
    case "addMember":
      result = activeEngine.add_member(message.keyPackage);
      changedState = true;
      break;
    case "joinGroup":
      result = activeEngine.join_group(message.welcome);
      changedState = true;
      break;
    case "encryptMessage":
      result = activeEngine.encrypt_message(message.plaintext);
      changedState = true;
      break;
    case "processMessage":
      result = activeEngine.process_message(message.message);
      changedState = true;
      break;
    default:
      throw new Error("Commande MLS inconnue.");
  }

  // Un checkpoint précède toujours la confirmation envoyée à l'interface.
  if (changedState) {
    await writeEncryptedSnapshot(activeEngine, activeFileHandle, activeIdentity, activeCryptoKey);
  }
  return result;
}

self.addEventListener("message", (event) => {
  const message = event.data || {};
  const requestId = message.id ?? null;
  queue = queue.then(async () => {
    try {
      const result = await runCommand(message);
      self.postMessage({ id: requestId, ok: true, result });
    } catch (error) {
      self.postMessage({
        id: requestId,
        ok: false,
        error: error instanceof Error ? error.message : "Erreur interne du moteur MLS."
      });
    }
  });
});

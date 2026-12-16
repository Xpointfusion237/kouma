import { sendNativeBridgeCommand } from "./nativeMesh";

type MlsOpenResult = {
  authenticated: true;
  userId: string;
  ciphersuite: string;
};

type MlsKeyPackageResult = {
  keyPackage: string;
  signingPublicKey: string;
  ciphersuite: string;
};

function encodeBytes(value: Uint8Array): string {
  let binary = "";
  const chunkSize = 0x8000;
  for (let offset = 0; offset < value.length; offset += chunkSize) {
    binary += String.fromCharCode(...value.subarray(offset, offset + chunkSize));
  }
  return btoa(binary);
}

function decodeBytes(value: string): Uint8Array {
  const binary = atob(value);
  const result = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    result[index] = binary.charCodeAt(index);
  }
  return result;
}

async function command<T>(name: string, payload: Record<string, unknown> = {}): Promise<T> {
  const response = await sendNativeBridgeCommand(name, payload);
  if (!response.result) throw new Error("Réponse MLS Android incomplète.");
  return response.result as T;
}

/** Ouvre une session MLS uniquement après validation du JWT par Supabase Auth natif. */
export function openNativeMls(accessToken: string): Promise<MlsOpenResult> {
  if (!accessToken) return Promise.reject(new Error("Session KOUMA requise."));
  return command<MlsOpenResult>("mlsOpen", { accessToken });
}

export function closeNativeMls(): Promise<{ closed: boolean }> {
  return command("mlsClose");
}

/** Retourne le KeyPackage public ; l'enregistrement Supabase attend l'identité et l'appareil vérifiés. */
export async function createNativeMlsKeyPackage(): Promise<{
  keyPackage: Uint8Array;
  signingPublicKey: Uint8Array;
  ciphersuite: string;
}> {
  const result = await command<MlsKeyPackageResult>("mlsKeyPackage");
  return {
    keyPackage: decodeBytes(result.keyPackage),
    signingPublicKey: decodeBytes(result.signingPublicKey),
    ciphersuite: result.ciphersuite,
  };
}

export async function createNativeMlsGroup(): Promise<Uint8Array> {
  const result = await command<{ groupId: string }>("mlsCreateGroup");
  return decodeBytes(result.groupId);
}

export async function loadNativeMlsGroup(groupId: Uint8Array): Promise<void> {
  await command("mlsLoadGroup", { groupId: encodeBytes(groupId) });
}

export async function joinNativeMlsGroup(welcome: Uint8Array): Promise<Uint8Array> {
  const result = await command<{ groupId: string }>("mlsJoinGroup", { welcome: encodeBytes(welcome) });
  return decodeBytes(result.groupId);
}

/** Retourne le paquet KMG1 : Commit public + Welcome privé au nouveau membre. */
export async function addNativeMlsMember(keyPackage: Uint8Array): Promise<Uint8Array> {
  const result = await command<{ invitation: string }>("mlsAddMember", {
    keyPackage: encodeBytes(keyPackage),
  });
  return decodeBytes(result.invitation);
}

export async function encryptNativeMlsMessage(plaintext: Uint8Array): Promise<Uint8Array> {
  const result = await command<{ ciphertext: string }>("mlsEncrypt", {
    plaintext: encodeBytes(plaintext),
  });
  return decodeBytes(result.ciphertext);
}

/** null signifie qu'un Commit/Proposal a été traité sans message applicatif. */
export async function processNativeMlsMessage(message: Uint8Array): Promise<Uint8Array | null> {
  const result = await command<{ hasPlaintext: boolean; plaintext: string | null }>("mlsProcess", {
    message: encodeBytes(message),
  });
  return result.hasPlaintext && result.plaintext ? decodeBytes(result.plaintext) : null;
}

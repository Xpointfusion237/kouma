/**
 * Typed client for KOUMA's Android BLE discovery bridge.
 * Web builds remain safe: calls fail clearly when the native bridge is absent.
 */

type NativeMeshState = "starting" | "running" | "stopped";

type NativeBridgeResponse = {
  id: string;
  ok: boolean;
  result?: { state?: NativeMeshState; [key: string]: unknown };
  error?: string;
};

type NativeBridge = {
  postMessage: (message: string) => void;
  onmessage: ((event: MessageEvent<string>) => void) | null;
};

declare global {
  interface Window {
    koumaNative?: NativeBridge;
  }
}

const pending = new Map<
  string,
  { resolve: (value: NativeBridgeResponse) => void; reject: (reason: Error) => void; timeout: number }
>();

let listenerInstalled = false;

function installResponseListener(): void {
  if (listenerInstalled || !window.koumaNative) return;
  window.koumaNative.onmessage = (event: MessageEvent<string>) => {
    let response: NativeBridgeResponse;
    try {
      response = JSON.parse(event.data) as NativeBridgeResponse;
    } catch {
      return;
    }
    const request = pending.get(response.id);
    if (!request) return;
    window.clearTimeout(request.timeout);
    pending.delete(response.id);
    if (response.ok) request.resolve(response);
    else request.reject(new Error(response.error || "Erreur du pont Android KOUMA."));
  };
  listenerInstalled = true;
}

export function sendNativeBridgeCommand(command: string, payload: Record<string, unknown> = {}): Promise<NativeBridgeResponse> {
  if (!window.koumaNative) {
    return Promise.reject(new Error("La découverte Mesh Bluetooth est disponible uniquement dans l’application Android KOUMA."));
  }

  installResponseListener();
  const id = globalThis.crypto?.randomUUID?.() ?? `mesh-${Date.now()}-${Math.random().toString(16).slice(2)}`;

  return new Promise((resolve, reject) => {
    const timeout = window.setTimeout(() => {
      pending.delete(id);
      reject(new Error("Le service Bluetooth KOUMA ne répond pas."));
    }, 15_000);

    pending.set(id, { resolve, reject, timeout });
    try {
      window.koumaNative?.postMessage(JSON.stringify({ ...payload, id, command }));
    } catch {
      window.clearTimeout(timeout);
      pending.delete(id);
      reject(new Error("Impossible de communiquer avec le service Android KOUMA."));
    }
  });
}

function sendCommand(command: "meshStart" | "meshStop" | "meshStatus"): Promise<NativeBridgeResponse> {
  return sendNativeBridgeCommand(command);
}

export async function startNativeMeshDiscovery(): Promise<NativeMeshState> {
  const response = await sendCommand("meshStart");
  return response.result?.state ?? "starting";
}

export async function stopNativeMeshDiscovery(): Promise<NativeMeshState> {
  const response = await sendCommand("meshStop");
  return response.result?.state ?? "stopped";
}

export async function getNativeMeshDiscoveryState(): Promise<NativeMeshState> {
  const response = await sendCommand("meshStatus");
  return response.result?.state ?? "stopped";
}

export type NativeMeshPeer = { nonce: string; rssi: number };

export function onNativeMeshPeer(callback: (peer: NativeMeshPeer) => void): () => void {
  const handler = (event: Event) => {
    const detail = (event as CustomEvent<NativeMeshPeer>).detail;
    if (detail && /^[0-9a-f]{16}$/.test(detail.nonce) && Number.isInteger(detail.rssi)) {
      callback(detail);
    }
  };
  window.addEventListener("kouma:mesh-peer", handler);
  return () => window.removeEventListener("kouma:mesh-peer", handler);
}

export function onNativeMeshError(callback: (message: string) => void): () => void {
  const handler = (event: Event) => {
    const detail = (event as CustomEvent<{ message?: string }>).detail;
    if (typeof detail?.message === "string") callback(detail.message);
  };
  window.addEventListener("kouma:mesh-error", handler);
  return () => window.removeEventListener("kouma:mesh-error", handler);
}

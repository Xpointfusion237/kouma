/**
 * Client TypeScript du moteur MLS isolé dans public/mls.worker.js.
 * Cette couche ne connecte pas encore la messagerie Supabase et n'active
 * aucune interface : elle fournit uniquement une API typée et testable.
 */

export interface MlsSessionInfo {
  ciphersuite: string;
  restored: boolean;
}

type MlsWorkerRequest =
  | { id: number; type: "open"; identity: string }
  | { id: number; type: "close" }
  | { id: number; type: "createKeyPackage" }
  | { id: number; type: "createGroup" }
  | { id: number; type: "loadGroup"; groupId: Uint8Array }
  | { id: number; type: "addMember"; keyPackage: Uint8Array }
  | { id: number; type: "joinGroup"; welcome: Uint8Array }
  | { id: number; type: "encryptMessage"; plaintext: Uint8Array }
  | { id: number; type: "processMessage"; message: Uint8Array };

interface MlsWorkerResponse {
  id: number | null;
  ok: boolean;
  result?: unknown;
  error?: string;
}

type MlsWorkerCommand = MlsWorkerRequest extends infer T
  ? T extends { id: number }
    ? Omit<T, "id">
    : never
  : never;

interface PendingRequest {
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
}

export class MlsWorkerClient {
  private readonly worker: Worker;
  private nextRequestId = 1;
  private readonly pending = new Map<number, PendingRequest>();
  private disposed = false;

  constructor() {
    this.worker = new Worker("/mls.worker.js", {
      type: "module",
      name: "kouma-mls",
    });

    this.worker.addEventListener("message", (event: MessageEvent<MlsWorkerResponse>) => {
      const response = event.data;
      if (typeof response?.id !== "number") return;

      const pending = this.pending.get(response.id);
      if (!pending) return;
      this.pending.delete(response.id);

      if (response.ok) {
        pending.resolve(response.result);
      } else {
        pending.reject(new Error(response.error || "Erreur du moteur MLS."));
      }
    });

    this.worker.addEventListener("error", (event: ErrorEvent) => {
      const error = new Error(event.message || "Le Worker MLS a rencontré une erreur.");
      this.rejectAll(error);
    });

    this.worker.addEventListener("messageerror", () => {
      this.rejectAll(new Error("Réponse du Worker MLS illisible."));
    });
  }

  private rejectAll(error: Error): void {
    for (const pending of this.pending.values()) pending.reject(error);
    this.pending.clear();
  }

  private request<T>(message: MlsWorkerCommand): Promise<T> {
    if (this.disposed) {
      return Promise.reject(new Error("Le client MLS est fermé."));
    }

    const id = this.nextRequestId++;
    return new Promise<T>((resolve, reject) => {
      this.pending.set(id, {
        resolve: (value) => resolve(value as T),
        reject,
      });

      try {
        this.worker.postMessage({ ...message, id } as MlsWorkerRequest);
      } catch (error) {
        this.pending.delete(id);
        reject(error instanceof Error ? error : new Error("Envoi au Worker MLS impossible."));
      }
    });
  }

  open(identity: string): Promise<MlsSessionInfo> {
    return this.request<MlsSessionInfo>({ type: "open", identity });
  }

  createKeyPackage(): Promise<Uint8Array> {
    return this.request<Uint8Array>({ type: "createKeyPackage" });
  }

  createGroup(): Promise<Uint8Array> {
    return this.request<Uint8Array>({ type: "createGroup" });
  }

  loadGroup(groupId: Uint8Array): Promise<true> {
    return this.request<true>({ type: "loadGroup", groupId });
  }

  addMember(keyPackage: Uint8Array): Promise<Uint8Array> {
    return this.request<Uint8Array>({ type: "addMember", keyPackage });
  }

  joinGroup(welcome: Uint8Array): Promise<Uint8Array> {
    return this.request<Uint8Array>({ type: "joinGroup", welcome });
  }

  encryptMessage(plaintext: Uint8Array): Promise<Uint8Array> {
    return this.request<Uint8Array>({ type: "encryptMessage", plaintext });
  }

  processMessage(message: Uint8Array): Promise<Uint8Array | undefined> {
    return this.request<Uint8Array | undefined>({ type: "processMessage", message });
  }

  async close(): Promise<void> {
    await this.request<{ closed: true }>({ type: "close" });
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.rejectAll(new Error("Le client MLS a été fermé."));
    this.worker.terminate();
  }
}

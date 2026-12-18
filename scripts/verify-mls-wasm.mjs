import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { webcrypto } from "node:crypto";

if (!globalThis.crypto) {
  Object.defineProperty(globalThis, "crypto", { value: webcrypto });
}

const wasmPath = resolve("public/wasm/kouma_mls_bg.wasm");
const jsPath = resolve("public/wasm/kouma_mls.js");
const wasm = await import(pathToFileURL(jsPath).href);
await wasm.default(await readFile(wasmPath));

const aliceIdentity = "kouma-ci-alice";
const bobIdentity = "kouma-ci-bob";
const alice = new wasm.WasmMlsEngine(aliceIdentity);
const bob = new wasm.WasmMlsEngine(bobIdentity);

assert.match(alice.ciphersuite_name(), /^MLS_128_DHKEMX25519_AES128GCM_SHA256_Ed25519$/);

const bobKeyPackage = bob.create_key_package();
assert.ok(bobKeyPackage.length > 0, "Le KeyPackage public de Bob doit être créé.");

const aliceGroupId = alice.create_group();
const invitation = alice.add_member(bobKeyPackage);
assert.equal(Buffer.from(invitation).toString("ascii", 0, 4), "KMG1");

const view = Buffer.from(invitation);
let offset = 4;
const commitLength = view.readUInt32BE(offset);
offset += 4 + commitLength;
const welcomeLength = view.readUInt32BE(offset);
offset += 4;
const welcome = view.subarray(offset, offset + welcomeLength);
assert.equal(offset + welcomeLength, view.length, "Le paquet d'invitation doit être complet.");

const bobGroupId = bob.join_group(welcome);
assert.deepEqual(Buffer.from(aliceGroupId), Buffer.from(bobGroupId));

const aliceSnapshot = alice.export_snapshot();
const bobSnapshot = bob.export_snapshot();
assert.ok(aliceSnapshot.length > 0 && bobSnapshot.length > 0);

const restoredAlice = wasm.WasmMlsEngine.restore(aliceIdentity, aliceSnapshot);
const restoredBob = wasm.WasmMlsEngine.restore(bobIdentity, bobSnapshot);
restoredAlice.load_group(aliceGroupId);
restoredBob.load_group(bobGroupId);

const plaintext = Buffer.from("KOUMA MLS persistence smoke test");
const encrypted = restoredAlice.encrypt_message(plaintext);
assert.notDeepEqual(Buffer.from(encrypted), plaintext, "Le message ne doit pas être stocké en clair.");
const received = restoredBob.process_message(encrypted);
assert.ok(received, "Bob doit recevoir le message après restauration.");
assert.deepEqual(Buffer.from(received), plaintext, "L'échange MLS doit fonctionner après restauration.");

console.log("MLS WASM OK : KeyPackage, groupe, snapshots restaurés et échange chiffré vérifiés.");

//! Moteur cryptographique MLS de KOUMA.
//!
//! Les secrets et clés privées restent dans le stockage local du fournisseur
//! OpenMLS. Seul le KeyPackage public est exportable vers le service de relais.
//! Aucun texte de message ni état privé n'est envoyé à Supabase.

use openmls::{
    credentials::{BasicCredential, CredentialWithKey},
    key_packages::{KeyPackage, KeyPackageIn},
    prelude::{Ciphersuite, MlsGroup, MlsGroupCreateConfig, MlsMessageIn, ProcessedMessageContent, ProtocolVersion, SignatureScheme, StagedWelcome},
};
use openmls_basic_credential::SignatureKeyPair;
use openmls_rust_crypto::OpenMlsRustCrypto;
#[cfg(target_arch = "wasm32")]
use openmls_rust_crypto::{MemoryStorage, RustCrypto};
use openmls::prelude::OpenMlsProvider;
use tls_codec::{Deserialize, Serialize};

/// Profil cryptographique unique initial de KOUMA (RFC 9420).
pub const KOUMA_CIPHERSUITE: Ciphersuite =
    Ciphersuite::MLS_128_DHKEMX25519_AES128GCM_SHA256_Ed25519;

/// Limite de taille pour l'identité applicative encodée dans le Credential.
const MAX_IDENTITY_BYTES: usize = 256;

/// Instance locale MLS. Ne pas sérialiser cet objet vers le serveur.
pub struct MlsEngine<P = OpenMlsRustCrypto> {
    provider: P,
    signer: SignatureKeyPair,
    credential: CredentialWithKey,
    active_group: Option<MlsGroup>,
}

impl MlsEngine<OpenMlsRustCrypto> {
    /// Crée une session mémoire pour les tests et le navigateur.
    /// Android utilise obligatoirement le fournisseur SQLite chiffré ci-dessous.
    pub fn new(identity: &[u8]) -> Result<Self, String> {
        Self::with_provider(identity, OpenMlsRustCrypto::default())
    }
}

impl<P: OpenMlsProvider> MlsEngine<P> {
    fn with_provider(identity: &[u8], provider: P) -> Result<Self, String> {
        let signer = SignatureKeyPair::new(SignatureScheme::ED25519)
            .map_err(|error| format!("Génération de la clé de signature impossible: {error}"))?;
        signer.store(provider.storage())
            .map_err(|error| format!("Stockage local de la clé impossible: {error}"))?;
        Self::with_signer(identity, provider, signer)
    }

    fn with_signer(identity: &[u8], provider: P, signer: SignatureKeyPair) -> Result<Self, String> {
        if identity.is_empty() || identity.len() > MAX_IDENTITY_BYTES {
            return Err("L'identité doit contenir entre 1 et 256 octets".to_owned());
        }
        let credential = BasicCredential::new(identity.to_vec());
        let credential = CredentialWithKey {
            credential: credential.into(),
            signature_key: signer.public().into(),
        };
        Ok(Self { provider, signer, credential, active_group: None })
    }

    pub fn create_key_package(&self) -> Result<Vec<u8>, String> {
        let bundle = KeyPackage::builder()
            .build(KOUMA_CIPHERSUITE, &self.provider, &self.signer, self.credential.clone())
            .map_err(|error| format!("Création du KeyPackage impossible: {error}"))?;
        bundle.key_package().tls_serialize_detached()
            .map_err(|error| format!("Sérialisation du KeyPackage impossible: {error}"))
    }

    /// Crée un groupe MLS persistant dans le fournisseur local.
    pub fn create_group(&mut self) -> Result<Vec<u8>, String> {
        let config = MlsGroupCreateConfig::builder().ciphersuite(KOUMA_CIPHERSUITE).use_ratchet_tree_extension(true).build();
        let group = MlsGroup::new(&self.provider, &self.signer, &config, self.credential.clone()).map_err(|e| format!("Création du groupe MLS impossible: {e}"))?;
        let group_id = group.group_id().tls_serialize_detached().map_err(|e| format!("Sérialisation du GroupId impossible: {e}"))?;
        self.active_group = Some(group);
        Ok(group_id)
    }

    /// Recharge un groupe déjà persisté dans le stockage MLS chiffré.
    pub fn load_group(&mut self, group_id_bytes: &[u8]) -> Result<(), String> {
        let group_id = openmls::prelude::GroupId::tls_deserialize_exact(group_id_bytes).map_err(|e| format!("Identifiant de groupe MLS invalide: {e}"))?;
        let group = MlsGroup::load(self.provider.storage(), &group_id).map_err(|e| format!("Lecture du groupe MLS impossible: {e}"))?.ok_or_else(|| "Groupe MLS introuvable dans le stockage local".to_owned())?;
        self.active_group = Some(group);
        Ok(())
    }

    /// Ajoute un membre depuis son KeyPackage public signé. Sortie KMG1 = Commit + Welcome.
    pub fn add_member(&mut self, key_package_bytes: &[u8]) -> Result<Vec<u8>, String> {
        let key_package = KeyPackageIn::tls_deserialize_exact(key_package_bytes)
            .map_err(|e| format!("KeyPackage du membre invalide: {e}"))?
            .validate(self.provider.crypto(), ProtocolVersion::Mls10)
            .map_err(|e| format!("Signature ou validité du KeyPackage incorrecte: {e}"))?;
        let group = self.active_group.as_mut().ok_or_else(|| "Aucun groupe MLS actif".to_owned())?;
        let (commit, welcome, _group_info) = group.add_members(&self.provider, &self.signer, std::slice::from_ref(&key_package)).map_err(|e| format!("Ajout du membre MLS impossible: {e}"))?;
        group.merge_pending_commit(&self.provider).map_err(|e| format!("Validation du commit MLS impossible: {e}"))?;
        let commit = commit.tls_serialize_detached().map_err(|e| format!("Sérialisation du commit MLS impossible: {e}"))?;
        let welcome = welcome.tls_serialize_detached().map_err(|e| format!("Sérialisation du Welcome MLS impossible: {e}"))?;
        let commit_len: u32 = commit.len().try_into().map_err(|_| "Commit MLS trop volumineux".to_owned())?;
        let welcome_len: u32 = welcome.len().try_into().map_err(|_| "Welcome MLS trop volumineux".to_owned())?;
        let mut output = Vec::with_capacity(8 + commit.len() + welcome.len());
        output.extend_from_slice(b"KMG1"); output.extend_from_slice(&commit_len.to_be_bytes()); output.extend_from_slice(&commit);
        output.extend_from_slice(&welcome_len.to_be_bytes()); output.extend_from_slice(&welcome);
        Ok(output)
    }

    /// Rejoint un groupe à partir du Welcome MLS chiffré destiné à cet appareil.
    pub fn join_group_from_welcome(&mut self, welcome_bytes: &[u8]) -> Result<Vec<u8>, String> {
        let message = MlsMessageIn::tls_deserialize_exact(welcome_bytes).map_err(|e| format!("Welcome MLS invalide: {e}"))?;
        let welcome = match message.extract() {
            openmls::prelude::MlsMessageBodyIn::Welcome(welcome) => welcome,
            _ => return Err("Le paquet reçu ne contient pas un Welcome MLS".to_owned()),
        };
        let config = MlsGroupCreateConfig::builder().ciphersuite(KOUMA_CIPHERSUITE).use_ratchet_tree_extension(true).build();
        let staged = StagedWelcome::new_from_welcome(&self.provider, &config.join_config(), welcome, None)
            .map_err(|e| format!("Validation du Welcome MLS impossible: {e}"))?;
        let group = staged.into_group(&self.provider).map_err(|e| format!("Adhésion au groupe MLS impossible: {e}"))?;
        let group_id = group.group_id().tls_serialize_detached().map_err(|e| format!("Sérialisation du GroupId impossible: {e}"))?;
        self.active_group = Some(group);
        Ok(group_id)
    }

    /// Chiffre un message applicatif pour les membres du groupe actif.
    pub fn encrypt_group_message(&mut self, plaintext: &[u8]) -> Result<Vec<u8>, String> {
        let group = self.active_group.as_mut().ok_or_else(|| "Aucun groupe MLS actif".to_owned())?;
        let message = group.create_message(&self.provider, &self.signer, plaintext).map_err(|e| format!("Chiffrement du message MLS impossible: {e}"))?;
        message.tls_serialize_detached().map_err(|e| format!("Sérialisation du message MLS impossible: {e}"))
    }

    /// Traite un message MLS reçu, fusionne les commits valides et restitue le texte déchiffré.
    pub fn process_group_message(&mut self, message_bytes: &[u8]) -> Result<Option<Vec<u8>>, String> {
        let message = MlsMessageIn::tls_deserialize_exact(message_bytes).map_err(|e| format!("Message MLS reçu invalide: {e}"))?;
        let protocol_message = message.try_into_protocol_message().map_err(|e| format!("Message MLS non protocolaire: {e}"))?;
        let group = self.active_group.as_mut().ok_or_else(|| "Aucun groupe MLS actif".to_owned())?;
        let processed = group.process_message(&self.provider, protocol_message).map_err(|e| format!("Validation/déchiffrement MLS impossible: {e}"))?;
        match processed.into_content() {
            ProcessedMessageContent::ApplicationMessage(message) => Ok(Some(message.into_bytes())),
            ProcessedMessageContent::StagedCommitMessage(staged) => { group.merge_staged_commit(&self.provider, *staged).map_err(|e| format!("Fusion du commit reçu impossible: {e}"))?; Ok(None) }
            ProcessedMessageContent::ProposalMessage(_) => Ok(None),
            ProcessedMessageContent::ExternalJoinProposalMessage(_) => Ok(None),
            ProcessedMessageContent::OwnPendingCommit => { group.merge_pending_commit(&self.provider).map_err(|e| format!("Fusion du commit local impossible: {e}"))?; Ok(None) },
            // Un message privé renvoyé par le relais peut être notre propre écho :
            // OpenMLS ne le déchiffre pas et son expéditeur n'est pas authentifié.
            ProcessedMessageContent::OwnPrivateMessage => Ok(None)
        }
    }

    pub const fn ciphersuite_name(&self) -> &'static str {
        "MLS_128_DHKEMX25519_AES128GCM_SHA256_Ed25519"
    }
}

#[cfg(target_os = "android")]
impl MlsEngine<android_storage::AndroidMlsProvider> {
    pub fn new_android(identity: &[u8], database_path: &std::path::Path, data_key: &[u8]) -> Result<Self, String> {
        use sha2::Digest;
        if identity.is_empty() || identity.len() > MAX_IDENTITY_BYTES {
            return Err("L'identité doit contenir entre 1 et 256 octets".to_owned());
        }
        let public_key_path = database_path.with_extension("signing-key.pub");
        if database_path.exists() && !public_key_path.exists() {
            return Err("La base MLS existe mais sa référence de clé manque ; ouverture refusée".to_owned());
        }
        let provider = android_storage::AndroidMlsProvider::open(database_path, data_key)?;
        let identity_fingerprint = sha2::Sha256::digest(identity);
        let signer = if public_key_path.exists() {
            let metadata = std::fs::read(&public_key_path)
                .map_err(|error| format!("Lecture de l'identité cryptographique impossible: {error}"))?;
            if metadata.len() != 64 || metadata[..32] != identity_fingerprint[..] {
                return Err("Cette base MLS est déjà liée à une autre identité ; ouverture refusée".to_owned());
            }
            let public_key = &metadata[32..];
            SignatureKeyPair::read(provider.storage(), public_key, SignatureScheme::ED25519)
                .ok_or_else(|| "La clé privée MLS enregistrée est absente ou illisible ; ouverture refusée".to_owned())?
        } else {
            let signer = SignatureKeyPair::new(SignatureScheme::ED25519)
                .map_err(|error| format!("Génération de la clé de signature impossible: {error}"))?;
            signer.store(provider.storage())
                .map_err(|error| format!("Persistance de la clé de signature impossible: {error}"))?;
            let mut metadata = Vec::with_capacity(64);
            metadata.extend_from_slice(&identity_fingerprint);
            metadata.extend_from_slice(signer.public());
            let temporary_path = public_key_path.with_extension("pub.tmp");
            std::fs::write(&temporary_path, &metadata)
                .map_err(|error| format!("Écriture de la référence publique impossible: {error}"))?;
            std::fs::rename(&temporary_path, &public_key_path)
                .map_err(|error| format!("Validation de la référence publique impossible: {error}"))?;
            signer
        };
        Self::with_signer(identity, provider, signer)
    }
}

// Fournisseur navigateur : même stockage OpenMLS standard, avec points de contrôle
// exportables. Le Worker doit chiffrer chaque snapshot avant toute écriture OPFS.
#[cfg(target_arch = "wasm32")]
#[derive(Default)]
struct WasmPersistentProvider {
    crypto: RustCrypto,
    storage: MemoryStorage,
}

#[cfg(target_arch = "wasm32")]
impl OpenMlsProvider for WasmPersistentProvider {
    type CryptoProvider = RustCrypto;
    type RandProvider = RustCrypto;
    type StorageProvider = MemoryStorage;

    fn storage(&self) -> &Self::StorageProvider { &self.storage }
    fn crypto(&self) -> &Self::CryptoProvider { &self.crypto }
    fn rand(&self) -> &Self::RandProvider { &self.crypto }
}

#[cfg(target_arch = "wasm32")]
impl MlsEngine<WasmPersistentProvider> {
    const SNAPSHOT_MAGIC: &'static [u8; 8] = b"KMLSDB01";
    const MAX_SNAPSHOT_BYTES: usize = 32 * 1024 * 1024;
    const MAX_SNAPSHOT_ENTRIES: usize = 100_000;

    /// Ouvre une session navigateur neuve ou restaure un snapshot MLS authentifié
    /// par le Worker. Les octets reçus doivent avoir été déchiffrés par le Worker.
    fn new_wasm(identity: &[u8], snapshot: Option<&[u8]>) -> Result<Self, String> {
        if identity.is_empty() || identity.len() > MAX_IDENTITY_BYTES {
            return Err("L'identité doit contenir entre 1 et 256 octets".to_owned());
        }
        let provider = WasmPersistentProvider::default();
        let signer = if let Some(bytes) = snapshot {
            let public_key = Self::restore_snapshot_map(provider.storage(), bytes)?;
            SignatureKeyPair::read(provider.storage(), &public_key, SignatureScheme::ED25519)
                .ok_or_else(|| "La clé de signature MLS est absente du snapshot ; restauration refusée".to_owned())?
        } else {
            let signer = SignatureKeyPair::new(SignatureScheme::ED25519)
                .map_err(|error| format!("Génération de la clé MLS impossible: {error}"))?;
            signer.store(provider.storage())
                .map_err(|error| format!("Stockage de la clé MLS impossible: {error}"))?;
            signer
        };
        Self::with_signer(identity, provider, signer)
    }

    fn restore_snapshot_map(storage: &MemoryStorage, bytes: &[u8]) -> Result<Vec<u8>, String> {
        use std::collections::HashMap;
        if bytes.len() > Self::MAX_SNAPSHOT_BYTES || bytes.len() < 8 + 2 + 4 {
            return Err("Taille de snapshot MLS invalide".to_owned());
        }
        let mut cursor = 0usize;
        let take = |cursor: &mut usize, count: usize| -> Result<&[u8], String> {
            let end = cursor.checked_add(count).ok_or_else(|| "Snapshot MLS trop volumineux".to_owned())?;
            if end > bytes.len() { return Err("Snapshot MLS tronqué".to_owned()); }
            let slice = &bytes[*cursor..end];
            *cursor = end;
            Ok(slice)
        };
        if take(&mut cursor, 8)? != Self::SNAPSHOT_MAGIC {
            return Err("Version de snapshot MLS inconnue".to_owned());
        }
        let public_len = u16::from_be_bytes(take(&mut cursor, 2)?.try_into().unwrap()) as usize;
        if public_len == 0 || public_len > 256 {
            return Err("Référence de clé publique MLS invalide".to_owned());
        }
        let public_key = take(&mut cursor, public_len)?.to_vec();
        let count = u32::from_be_bytes(take(&mut cursor, 4)?.try_into().unwrap()) as usize;
        if count > Self::MAX_SNAPSHOT_ENTRIES {
            return Err("Trop d'entrées dans le snapshot MLS".to_owned());
        }
        let mut values = HashMap::with_capacity(count);
        for _ in 0..count {
            let key_len = u32::from_be_bytes(take(&mut cursor, 4)?.try_into().unwrap()) as usize;
            let value_len = u32::from_be_bytes(take(&mut cursor, 4)?.try_into().unwrap()) as usize;
            if key_len == 0 || key_len > 1024 * 1024 || value_len > 16 * 1024 * 1024 {
                return Err("Entrée du snapshot MLS hors limites".to_owned());
            }
            let key = take(&mut cursor, key_len)?.to_vec();
            let value = take(&mut cursor, value_len)?.to_vec();
            if values.insert(key, value).is_some() {
                return Err("Clé dupliquée dans le snapshot MLS".to_owned());
            }
        }
        if cursor != bytes.len() {
            return Err("Données supplémentaires dans le snapshot MLS".to_owned());
        }
        *storage.values.write().map_err(|_| "Verrou du stockage MLS indisponible".to_owned())? = values;
        Ok(public_key)
    }

    /// Sérialise l'état OpenMLS complet en mémoire. Le résultat contient des secrets :
    /// le code appelant doit le chiffrer immédiatement avec WebCrypto AES-GCM.
    fn export_snapshot(&self) -> Result<Vec<u8>, String> {
        let values = self.provider.storage.values.read()
            .map_err(|_| "Lecture du stockage MLS impossible".to_owned())?;
        if values.len() > Self::MAX_SNAPSHOT_ENTRIES {
            return Err("Trop d'entrées dans le stockage MLS".to_owned());
        }
        let public_key = self.signer.public();
        let public_len: u16 = public_key.len().try_into()
            .map_err(|_| "Clé publique MLS trop volumineuse".to_owned())?;
        let mut entries: Vec<_> = values.iter().collect();
        entries.sort_unstable_by(|a, b| a.0.cmp(b.0));
        let estimated = 8usize + 2 + public_key.len() + 4 + entries.iter().map(|(k,v)| 8 + k.len() + v.len()).sum::<usize>();
        if estimated > Self::MAX_SNAPSHOT_BYTES {
            return Err("Snapshot MLS supérieur à 32 Mio".to_owned());
        }
        let mut output = Vec::with_capacity(estimated);
        output.extend_from_slice(Self::SNAPSHOT_MAGIC);
        output.extend_from_slice(&public_len.to_be_bytes());
        output.extend_from_slice(public_key);
        output.extend_from_slice(&(entries.len() as u32).to_be_bytes());
        for (key, value) in entries {
            let key_len: u32 = key.len().try_into().map_err(|_| "Clé de stockage MLS trop longue".to_owned())?;
            let value_len: u32 = value.len().try_into().map_err(|_| "Valeur de stockage MLS trop longue".to_owned())?;
            output.extend_from_slice(&key_len.to_be_bytes());
            output.extend_from_slice(&value_len.to_be_bytes());
            output.extend_from_slice(key);
            output.extend_from_slice(value);
        }
        Ok(output)
    }
}

// API JavaScript exposée uniquement sur la cible WebAssembly navigateur.
#[cfg(target_arch = "wasm32")]
mod wasm {
    use super::{MlsEngine, WasmPersistentProvider};
    use wasm_bindgen::prelude::*;

    /// Moteur MLS navigateur temporaire en mémoire.
    ///
    /// Cette API ne doit pas être utilisée en production tant qu'un fournisseur
    /// de stockage persistant et chiffré n'est pas raccordé.
    #[wasm_bindgen]
    pub struct WasmMlsEngine {
        inner: MlsEngine<WasmPersistentProvider>,
    }

    #[wasm_bindgen]
    impl WasmMlsEngine {
        /// Initialise une identité MLS locale pour cette session navigateur.
        #[wasm_bindgen(constructor)]
        pub fn new(identity: String) -> Result<WasmMlsEngine, JsValue> {
            let inner = MlsEngine::<WasmPersistentProvider>::new_wasm(identity.as_bytes(), None)
                .map_err(|error| JsValue::from_str(&error))?;
            Ok(Self { inner })
        }

        /// Restaure une session depuis un snapshot déchiffré par le Worker.
        pub fn restore(identity: String, snapshot: &[u8]) -> Result<WasmMlsEngine, JsValue> {
            let inner = MlsEngine::<WasmPersistentProvider>::new_wasm(identity.as_bytes(), Some(snapshot))
                .map_err(|error| JsValue::from_str(&error))?;
            Ok(Self { inner })
        }

        /// Exporte un snapshot sensible ; le Worker doit le chiffrer avant stockage.
        pub fn export_snapshot(&self) -> Result<Vec<u8>, JsValue> {
            self.inner.export_snapshot().map_err(|error| JsValue::from_str(&error))
        }

        /// Retourne uniquement le KeyPackage public signé (format TLS MLS).
        pub fn create_key_package(&self) -> Result<Vec<u8>, JsValue> {
            self.inner.create_key_package()
                .map_err(|error| JsValue::from_str(&error))
        }

        /// Crée un groupe MLS et retourne son identifiant public.
        pub fn create_group(&mut self) -> Result<Vec<u8>, JsValue> {
            self.inner.create_group()
                .map_err(|error| JsValue::from_str(&error))
        }

        /// Recharge un groupe de cette session mémoire.
        /// La restauration après rechargement de page n'est pas disponible.
        pub fn load_group(&mut self, group_id: &[u8]) -> Result<(), JsValue> {
            self.inner.load_group(group_id)
                .map_err(|error| JsValue::from_str(&error))
        }

        /// Ajoute un membre. Retourne le paquet KMG1 contenant Commit + Welcome.
        pub fn add_member(&mut self, key_package: &[u8]) -> Result<Vec<u8>, JsValue> {
            self.inner.add_member(key_package)
                .map_err(|error| JsValue::from_str(&error))
        }

        /// Rejoint un groupe à partir du Welcome destiné à cet appareil.
        pub fn join_group(&mut self, welcome: &[u8]) -> Result<Vec<u8>, JsValue> {
            self.inner.join_group_from_welcome(welcome)
                .map_err(|error| JsValue::from_str(&error))
        }

        /// Chiffre un message applicatif avec MLS.
        pub fn encrypt_message(&mut self, plaintext: &[u8]) -> Result<Vec<u8>, JsValue> {
            self.inner.encrypt_group_message(plaintext)
                .map_err(|error| JsValue::from_str(&error))
        }

        /// Traite un message MLS reçu ; null signifie Commit/Proposal sans texte.
        pub fn process_message(&mut self, message: &[u8]) -> Result<Option<Vec<u8>>, JsValue> {
            self.inner.process_group_message(message)
                .map_err(|error| JsValue::from_str(&error))
        }

        /// Identifiant du profil cryptographique utilisé.
        pub fn ciphersuite_name(&self) -> String {
            self.inner.ciphersuite_name().to_owned()
        }
    }
}

#[cfg(target_os = "android")]
mod android_storage;

// Pont JNI : seules les opérations explicitement exposées à Kotlin sont accessibles.
// Le stockage Android est chiffré avec une clé déverrouillée par Android Keystore.
#[cfg(target_os = "android")]
mod android_jni {
    use super::MlsEngine;
    use jni::{
        objects::{JByteArray, JClass, JString},
        sys::{jbyteArray, jlong, jstring},
        JNIEnv,
    };

    fn throw_error(env: &mut JNIEnv, message: &str) {
        let _ = env.throw_new("java/lang/IllegalStateException", message);
    }

    #[no_mangle]
    pub extern "system" fn Java_org_xpointfusion_kouma_MlsNative_nativeCreate(
        mut env: JNIEnv,
        _class: JClass,
        identity: JString,
        database_path: JString,
        data_key: JByteArray,
    ) -> jlong {
        let identity: String = match env.get_string(&identity) {
            Ok(value) => value.into(),
            Err(error) => { throw_error(&mut env, &format!("Lecture identité KOUMA impossible: {error}")); return 0; }
        };
        let database_path: String = match env.get_string(&database_path) {
            Ok(value) => value.into(),
            Err(error) => { throw_error(&mut env, &format!("Lecture du chemin MLS impossible: {error}")); return 0; }
        };
        let mut data_key = match env.convert_byte_array(&data_key) {
            Ok(value) => value,
            Err(error) => { throw_error(&mut env, &format!("Lecture de la clé de stockage impossible: {error}")); return 0; }
        };
        let result = MlsEngine::<super::android_storage::AndroidMlsProvider>::new_android(
            identity.as_bytes(), std::path::Path::new(&database_path), &data_key
        );
        data_key.fill(0);
        match result {
            Ok(engine) => Box::into_raw(Box::new(engine)) as jlong,
            Err(error) => {
                throw_error(&mut env, &error);
                0
            }
        }
    }

    #[no_mangle]
    pub extern "system" fn Java_org_xpointfusion_kouma_MlsNative_nativeCreateKeyPackage(
        mut env: JNIEnv,
        _class: JClass,
        handle: jlong,
    ) -> jbyteArray {
        if handle == 0 {
            throw_error(&mut env, "Session MLS KOUMA invalide");
            return std::ptr::null_mut();
        }

        let engine = unsafe { &*(handle as *const MlsEngine<super::android_storage::AndroidMlsProvider>) };
        match engine.create_key_package() {
            Ok(bytes) => match env.byte_array_from_slice(&bytes) {
                Ok(array) => array.into_raw(),
                Err(error) => {
                    throw_error(&mut env, &format!("Retour KeyPackage impossible: {error}"));
                    std::ptr::null_mut()
                }
            },
            Err(error) => {
                throw_error(&mut env, &error);
                std::ptr::null_mut()
            }
        }
    }

    #[no_mangle]
    pub extern "system" fn Java_org_xpointfusion_kouma_MlsNative_nativeSignerPublicKey(
        mut env: JNIEnv,
        _class: JClass,
        handle: jlong,
    ) -> jbyteArray {
        if handle == 0 {
            throw_error(&mut env, "Session MLS KOUMA invalide");
            return std::ptr::null_mut();
        }
        let engine = unsafe { &*(handle as *const MlsEngine<super::android_storage::AndroidMlsProvider>) };
        match env.byte_array_from_slice(engine.signer.public()) {
            Ok(array) => array.into_raw(),
            Err(error) => {
                throw_error(&mut env, &format!("Lecture de la clé publique MLS impossible: {error}"));
                std::ptr::null_mut()
            }
        }
    }
    #[no_mangle]
    pub extern "system" fn Java_org_xpointfusion_kouma_MlsNative_nativeCiphersuiteName(
        mut env: JNIEnv,
        _class: JClass,
        handle: jlong,
    ) -> jstring {
        if handle == 0 {
            throw_error(&mut env, "Session MLS KOUMA invalide");
            return std::ptr::null_mut();
        }

        let engine = unsafe { &*(handle as *const MlsEngine<super::android_storage::AndroidMlsProvider>) };
        match env.new_string(engine.ciphersuite_name()) {
            Ok(value) => value.into_raw(),
            Err(error) => {
                throw_error(&mut env, &format!("Lecture du profil MLS impossible: {error}"));
                std::ptr::null_mut()
            }
        }
    }

    #[no_mangle]
    pub extern "system" fn Java_org_xpointfusion_kouma_MlsNative_nativeCreateGroup(mut env: JNIEnv, _class: JClass, handle: jlong) -> jbyteArray {
        if handle == 0 { throw_error(&mut env, "Session MLS KOUMA invalide"); return std::ptr::null_mut(); }
        let engine = unsafe { &mut *(handle as *mut MlsEngine<super::android_storage::AndroidMlsProvider>) };
        match engine.create_group() {
            Ok(bytes) => match env.byte_array_from_slice(&bytes) { Ok(array) => array.into_raw(), Err(e) => { throw_error(&mut env, &format!("Retour GroupId impossible: {e}")); std::ptr::null_mut() } },
            Err(e) => { throw_error(&mut env, &e); std::ptr::null_mut() }
        }
    }

    #[no_mangle]
    pub extern "system" fn Java_org_xpointfusion_kouma_MlsNative_nativeLoadGroup(mut env: JNIEnv, _class: JClass, handle: jlong, group_id: JByteArray) {
        if handle == 0 { throw_error(&mut env, "Session MLS KOUMA invalide"); return; }
        let bytes = match env.convert_byte_array(&group_id) { Ok(v) => v, Err(e) => { throw_error(&mut env, &format!("Lecture GroupId impossible: {e}")); return; } };
        let engine = unsafe { &mut *(handle as *mut MlsEngine<super::android_storage::AndroidMlsProvider>) };
        if let Err(e) = engine.load_group(&bytes) { throw_error(&mut env, &e); }
    }

    #[no_mangle]
    pub extern "system" fn Java_org_xpointfusion_kouma_MlsNative_nativeJoinGroup(mut env: JNIEnv, _class: JClass, handle: jlong, welcome: JByteArray) -> jbyteArray {
        if handle == 0 { throw_error(&mut env, "Session MLS KOUMA invalide"); return std::ptr::null_mut(); }
        let bytes = match env.convert_byte_array(&welcome) { Ok(v) => v, Err(e) => { throw_error(&mut env, &format!("Lecture Welcome impossible: {e}")); return std::ptr::null_mut(); } };
        let engine = unsafe { &mut *(handle as *mut MlsEngine<super::android_storage::AndroidMlsProvider>) };
        match engine.join_group_from_welcome(&bytes) {
            Ok(v) => match env.byte_array_from_slice(&v) { Ok(a) => a.into_raw(), Err(e) => { throw_error(&mut env, &format!("Retour GroupId impossible: {e}")); std::ptr::null_mut() } },
            Err(e) => { throw_error(&mut env, &e); std::ptr::null_mut() }
        }
    }

    #[no_mangle]
    pub extern "system" fn Java_org_xpointfusion_kouma_MlsNative_nativeAddMember(mut env: JNIEnv, _class: JClass, handle: jlong, key_package: JByteArray) -> jbyteArray {
        if handle == 0 { throw_error(&mut env, "Session MLS KOUMA invalide"); return std::ptr::null_mut(); }
        let bytes = match env.convert_byte_array(&key_package) { Ok(v) => v, Err(e) => { throw_error(&mut env, &format!("Lecture KeyPackage impossible: {e}")); return std::ptr::null_mut(); } };
        let engine = unsafe { &mut *(handle as *mut MlsEngine<super::android_storage::AndroidMlsProvider>) };
        match engine.add_member(&bytes) {
            Ok(v) => match env.byte_array_from_slice(&v) { Ok(a) => a.into_raw(), Err(e) => { throw_error(&mut env, &format!("Retour Commit/Welcome impossible: {e}")); std::ptr::null_mut() } },
            Err(e) => { throw_error(&mut env, &e); std::ptr::null_mut() }
        }
    }

    #[no_mangle]
    pub extern "system" fn Java_org_xpointfusion_kouma_MlsNative_nativeEncryptGroupMessage(mut env: JNIEnv, _class: JClass, handle: jlong, plaintext: JByteArray) -> jbyteArray {
        if handle == 0 { throw_error(&mut env, "Session MLS KOUMA invalide"); return std::ptr::null_mut(); }
        let bytes = match env.convert_byte_array(&plaintext) { Ok(v) => v, Err(e) => { throw_error(&mut env, &format!("Lecture du message impossible: {e}")); return std::ptr::null_mut(); } };
        let engine = unsafe { &mut *(handle as *mut MlsEngine<super::android_storage::AndroidMlsProvider>) };
        match engine.encrypt_group_message(&bytes) {
            Ok(v) => match env.byte_array_from_slice(&v) { Ok(a) => a.into_raw(), Err(e) => { throw_error(&mut env, &format!("Retour message chiffré impossible: {e}")); std::ptr::null_mut() } },
            Err(e) => { throw_error(&mut env, &e); std::ptr::null_mut() }
        }
    }

    #[no_mangle]
    pub extern "system" fn Java_org_xpointfusion_kouma_MlsNative_nativeProcessGroupMessage(mut env: JNIEnv, _class: JClass, handle: jlong, message: JByteArray) -> jbyteArray {
        if handle == 0 { throw_error(&mut env, "Session MLS KOUMA invalide"); return std::ptr::null_mut(); }
        let bytes = match env.convert_byte_array(&message) { Ok(v) => v, Err(e) => { throw_error(&mut env, &format!("Lecture du message MLS impossible: {e}")); return std::ptr::null_mut(); } };
        let engine = unsafe { &mut *(handle as *mut MlsEngine<super::android_storage::AndroidMlsProvider>) };
        match engine.process_group_message(&bytes) {
            Ok(Some(v)) => match env.byte_array_from_slice(&v) { Ok(a) => a.into_raw(), Err(e) => { throw_error(&mut env, &format!("Retour texte déchiffré impossible: {e}")); std::ptr::null_mut() } },
            Ok(None) => std::ptr::null_mut(),
            Err(e) => { throw_error(&mut env, &e); std::ptr::null_mut() }
        }
    }

    #[no_mangle]
    pub extern "system" fn Java_org_xpointfusion_kouma_MlsNative_nativeDestroy(
        _env: JNIEnv,
        _class: JClass,
        handle: jlong,
    ) {
        if handle != 0 {
            // Le handle est créé une seule fois par nativeCreate et détruit par Kotlin close().
            unsafe { drop(Box::from_raw(handle as *mut MlsEngine<super::android_storage::AndroidMlsProvider>)); }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn refuses_empty_identity() {
        assert!(MlsEngine::new(b"").is_err());
    }

    #[test]
    fn creates_a_public_key_package() {
        let engine = MlsEngine::new(b"kouma-test-device").expect("identity creation");
        let key_package = engine
            .create_key_package()
            .expect("public KeyPackage creation");

        assert!(!key_package.is_empty());
        assert_eq!(
            engine.ciphersuite_name(),
            "MLS_128_DHKEMX25519_AES128GCM_SHA256_Ed25519"
        );
    }

    #[test]
    fn engine_api_invites_member_and_exchanges_encrypted_messages() {
        let mut alice = MlsEngine::new(b"kouma-engine-alice").expect("Alice identity");
        let mut bob = MlsEngine::new(b"kouma-engine-bob").expect("Bob identity");
        let bob_key_package = bob.create_key_package().expect("Bob public KeyPackage");
        let group_id = alice.create_group().expect("Alice creates persistent group");
        assert!(!group_id.is_empty());

        let invitation = alice.add_member(&bob_key_package).expect("Alice adds Bob");
        assert!(invitation.starts_with(b"KMG1"));
        let commit_len = u32::from_be_bytes(invitation[4..8].try_into().expect("commit length")) as usize;
        let welcome_offset = 8 + commit_len;
        let welcome_len = u32::from_be_bytes(invitation[welcome_offset..welcome_offset + 4].try_into().expect("welcome length")) as usize;
        let welcome = &invitation[welcome_offset + 4..welcome_offset + 4 + welcome_len];
        assert_eq!(welcome_offset + 4 + welcome_len, invitation.len());
        bob.join_group_from_welcome(welcome).expect("Bob joins via Welcome");

        let from_alice = alice.encrypt_group_message(b"message secret Alice vers Bob").expect("Alice encrypts");
        assert_eq!(bob.process_group_message(&from_alice).expect("Bob decrypts").expect("application payload"), b"message secret Alice vers Bob");

        let from_bob = bob.encrypt_group_message(b"reponse secrete Bob vers Alice").expect("Bob encrypts");
        assert_eq!(alice.process_group_message(&from_bob).expect("Alice decrypts").expect("application payload"), b"reponse secrete Bob vers Alice");
    }

    /// Vérifie un vrai échange MLS entre deux moteurs indépendants.
    /// Le test utilise le stockage mémoire uniquement : il ne valide pas encore
    /// la persistance sur disque ou dans IndexedDB.
    #[test]
    fn two_members_exchange_an_encrypted_application_message() {
        use openmls::prelude::{
            MlsGroup, MlsGroupCreateConfig, MlsMessageBodyIn, MlsMessageIn,
            ProcessedMessageContent, StagedWelcome,
        };

        let alice = MlsEngine::new(b"kouma-alice-device").expect("Alice identity");
        let bob = MlsEngine::new(b"kouma-bob-device").expect("Bob identity");

        let bob_key_package = KeyPackage::builder()
            .build(
                KOUMA_CIPHERSUITE,
                &bob.provider,
                &bob.signer,
                bob.credential.clone(),
            )
            .expect("Bob KeyPackage");

        let group_config = MlsGroupCreateConfig::builder()
            .ciphersuite(KOUMA_CIPHERSUITE)
            .use_ratchet_tree_extension(true)
            .build();

        let mut alice_group = MlsGroup::new(
            &alice.provider,
            &alice.signer,
            &group_config,
            alice.credential.clone(),
        )
        .expect("Alice group creation");

        let (_commit, welcome, _group_info) = alice_group
            .add_members(
                &alice.provider,
                &alice.signer,
                std::slice::from_ref(bob_key_package.key_package()),
            )
            .expect("Add Bob to the MLS group");

        alice_group
            .merge_pending_commit(&alice.provider)
            .expect("Alice commits the new epoch");

        let welcome: MlsMessageIn = welcome.into();
        let welcome = match welcome.extract() {
            MlsMessageBodyIn::Welcome(welcome) => welcome,
            _ => panic!("Expected an MLS Welcome message"),
        };

        let staged = StagedWelcome::new_from_welcome(
            &bob.provider,
            &group_config.join_config(),
            welcome,
            Some(alice_group.export_ratchet_tree().into()),
        )
        .expect("Bob validates the Welcome");

        let mut bob_group = staged
            .into_group(&bob.provider)
            .expect("Bob joins the MLS group");

        let plaintext = b"KOUMA MLS confidential test";
        let encrypted = alice_group
            .create_message(&alice.provider, &alice.signer, plaintext)
            .expect("Alice encrypts the application message");

        let encrypted: openmls::prelude::MlsMessageIn = encrypted.into();
        let protocol_message = encrypted
            .try_into_protocol_message()
            .expect("Encrypted MLS protocol message");
        let processed = bob_group
            .process_message(&bob.provider, protocol_message)
            .expect("Bob decrypts and validates the message");

        match processed.into_content() {
            ProcessedMessageContent::ApplicationMessage(message) => {
                assert_eq!(message.into_bytes(), plaintext);
            }
            _ => panic!("Expected an MLS application message"),
        }
    }
}

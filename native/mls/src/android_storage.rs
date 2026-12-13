//! Stockage Android OpenMLS : SQLite + codec AEAD.
#![cfg(target_os = "android")]

use aes_gcm::{
    aead::{Aead, KeyInit as AeadKeyInit},
    Aes256Gcm, Nonce,
};
use hmac::{Hmac, KeyInit as HmacKeyInit, Mac};
use openmls::prelude::OpenMlsProvider;
use openmls_rust_crypto::RustCrypto;
use openmls_sqlite_storage::{Codec, Connection, SqliteStorageProvider};
use serde::{de::DeserializeOwned, Serialize};
use sha2::Sha256;
use std::{
    io::{Error, ErrorKind},
    path::Path,
    sync::{Mutex, OnceLock},
};
use zeroize::Zeroizing;

type HmacSha256 = Hmac<Sha256>;

const FORMAT_VERSION: u8 = 1;
const NONCE_BYTES: usize = 12;
const TAG_BYTES: usize = 16;

#[derive(Default)]
struct StorageKeyState {
    key: Option<Zeroizing<[u8; 32]>>,
    active_providers: usize,
}

static STORAGE_KEY: OnceLock<Mutex<StorageKeyState>> = OnceLock::new();

fn storage_state() -> &'static Mutex<StorageKeyState> {
    STORAGE_KEY.get_or_init(|| Mutex::new(StorageKeyState::default()))
}

/// Réserve la DEK pour la durée de vie d'un fournisseur SQLite.
/// Plusieurs sessions peuvent partager la même clé ; une autre clé est refusée
/// tant qu'une base reste ouverte. La clé mémoire est effacée à la dernière fermeture.
fn reserve_storage_key(bytes: &[u8]) -> Result<(), String> {
    let key: [u8; 32] = bytes
        .try_into()
        .map_err(|_| "La clé de stockage MLS doit faire exactement 32 octets".to_owned())?;
    let candidate = Zeroizing::new(key);
    let mut state = storage_state()
        .lock()
        .map_err(|_| "Verrou de clé MLS indisponible".to_owned())?;

    if state.active_providers > 0 {
        if state.key.as_ref().is_some_and(|existing| existing.as_ref() == candidate.as_ref()) {
            state.active_providers += 1;
            return Ok(());
        }
        return Err("Fermez la session MLS active avant d'ouvrir une autre identité".to_owned());
    }

    state.key = Some(candidate);
    state.active_providers = 1;
    Ok(())
}

fn release_storage_key() {
    let mut state = match storage_state().lock() {
        Ok(state) => state,
        Err(poisoned) => poisoned.into_inner(),
    };
    state.active_providers = state.active_providers.saturating_sub(1);
    if state.active_providers == 0 {
        state.key.take();
    }
}

fn storage_key() -> Result<Zeroizing<[u8; 32]>, Error> {
    let state = storage_state()
        .lock()
        .map_err(|_| Error::new(ErrorKind::Other, "Verrou de clé MLS indisponible"))?;
    state
        .key
        .as_ref()
        .map(|key| Zeroizing::new(**key))
        .ok_or_else(|| Error::new(ErrorKind::PermissionDenied, "Clé MLS non initialisée"))
}

/// Canonicalise les types empruntés utilisés par les wrappers SQLite.
/// Les valeurs écrites via `&T` ou `&[T]` doivent retrouver le même tag
/// que `T` ou `Vec<T>` lors de la désérialisation.
fn canonical_type_name<T>() -> String {
    let mut name = std::any::type_name::<T>();
    while let Some(rest) = name.strip_prefix('&') {
        name = rest;
    }
    if let Some(inner) = name.strip_prefix('[').and_then(|value| value.strip_suffix(']')) {
        format!("alloc::vec::Vec<{inner}>")
    } else {
        name.to_owned()
    }
}
/// Le fournisseur SQLite sérialise également les clés de recherche via Codec.
/// Le nonce est donc déterministe et dérivé par HMAC du type + contenu :
/// une même clé logique produit les mêmes octets SQL, sans réutiliser un nonce
/// avec deux contenus différents sauf collision cryptographique négligeable.
/// Cela révèle l'égalité des valeurs stockées, mais pas leur contenu.
#[derive(Default)]
pub struct EncryptedCodec;

impl Codec for EncryptedCodec {
    type Error = Error;

    fn to_vec<T: Serialize>(value: &T) -> Result<Vec<u8>, Self::Error> {
        let plaintext = Zeroizing::new(
            serde_json::to_vec(value)
                .map_err(|error| Error::new(ErrorKind::InvalidData, error))?,
        );
        let master = storage_key()?;
        let canonical_type = canonical_type_name::<T>();
        let type_name = canonical_type.as_bytes();

        let mut encryption_mac = <HmacSha256 as HmacKeyInit>::new_from_slice(&master[..])
            .map_err(|_| Error::new(ErrorKind::InvalidInput, "Clé HMAC invalide"))?;
        encryption_mac.update(b"KOUMA-MLS-DB-ENC-v1");
        let encryption_key = Zeroizing::new(encryption_mac.finalize().into_bytes().to_vec());

        let mut nonce_mac = <HmacSha256 as HmacKeyInit>::new_from_slice(&master[..])
            .map_err(|_| Error::new(ErrorKind::InvalidInput, "Clé HMAC invalide"))?;
        nonce_mac.update(b"KOUMA-MLS-DB-NONCE-v1");
        nonce_mac.update(&(type_name.len() as u64).to_be_bytes());
        nonce_mac.update(type_name);
        nonce_mac.update(&plaintext);
        let nonce_digest = nonce_mac.finalize().into_bytes();
        let nonce = Nonce::from_slice(&nonce_digest[..NONCE_BYTES]);

        let cipher = Aes256Gcm::new_from_slice(encryption_key.as_slice())
            .map_err(|_| Error::new(ErrorKind::InvalidInput, "Clé AES invalide"))?;
        let ciphertext = cipher
            .encrypt(nonce, plaintext.as_ref())
            .map_err(|_| Error::new(ErrorKind::InvalidData, "Chiffrement SQLite MLS impossible"))?;

        let mut output = Vec::with_capacity(1 + NONCE_BYTES + ciphertext.len());
        output.push(FORMAT_VERSION);
        output.extend_from_slice(nonce);
        output.extend_from_slice(&ciphertext);
        Ok(output)
    }

    fn from_slice<T: DeserializeOwned>(slice: &[u8]) -> Result<T, Self::Error> {
        if slice.len() < 1 + NONCE_BYTES + TAG_BYTES || slice[0] != FORMAT_VERSION {
            return Err(Error::new(ErrorKind::InvalidData, "Format chiffré MLS invalide"));
        }

        let master = storage_key()?;
        let canonical_type = canonical_type_name::<T>();
        let type_name = canonical_type.as_bytes();

        let mut encryption_mac = <HmacSha256 as HmacKeyInit>::new_from_slice(&master[..])
            .map_err(|_| Error::new(ErrorKind::InvalidInput, "Clé HMAC invalide"))?;
        encryption_mac.update(b"KOUMA-MLS-DB-ENC-v1");
        let encryption_key = Zeroizing::new(encryption_mac.finalize().into_bytes().to_vec());

        let nonce = Nonce::from_slice(&slice[1..1 + NONCE_BYTES]);
        let ciphertext = &slice[1 + NONCE_BYTES..];
        let cipher = Aes256Gcm::new_from_slice(encryption_key.as_slice())
            .map_err(|_| Error::new(ErrorKind::InvalidInput, "Clé AES invalide"))?;
        let plaintext = Zeroizing::new(
            cipher
                .decrypt(nonce, ciphertext)
                .map_err(|_| Error::new(ErrorKind::PermissionDenied, "Authentification du stockage MLS refusée"))?,
        );

        let mut nonce_mac = <HmacSha256 as HmacKeyInit>::new_from_slice(&master[..])
            .map_err(|_| Error::new(ErrorKind::InvalidInput, "Clé HMAC invalide"))?;
        nonce_mac.update(b"KOUMA-MLS-DB-NONCE-v1");
        nonce_mac.update(&(type_name.len() as u64).to_be_bytes());
        nonce_mac.update(type_name);
        nonce_mac.update(&plaintext);
        let expected_nonce = nonce_mac.finalize().into_bytes();
        if expected_nonce[..NONCE_BYTES] != slice[1..1 + NONCE_BYTES] {
            return Err(Error::new(ErrorKind::PermissionDenied, "Nonce de stockage MLS incohérent"));
        }

        serde_json::from_slice(&plaintext)
            .map_err(|error| Error::new(ErrorKind::InvalidData, error))
    }
}

/// Assemble le moteur RustCrypto avec le stockage SQLite chiffré.
pub struct AndroidMlsProvider {
    crypto: RustCrypto,
    storage: SqliteStorageProvider<EncryptedCodec, Connection>,
}

impl AndroidMlsProvider {
    pub fn open(database_path: &Path, data_key: &[u8]) -> Result<Self, String> {
        reserve_storage_key(data_key)?;
        let result = (|| {
            let connection = Connection::open(database_path)
                .map_err(|error| format!("Ouverture de la base MLS impossible: {error}"))?;
            let mut storage = SqliteStorageProvider::<EncryptedCodec, Connection>::new(connection);
            storage
                .run_migrations()
                .map_err(|error| format!("Initialisation SQLite MLS impossible: {error}"))?;
            Ok(Self { crypto: RustCrypto::default(), storage })
        })();
        if result.is_err() {
            release_storage_key();
        }
        result
    }
}

impl OpenMlsProvider for AndroidMlsProvider {
    type CryptoProvider = RustCrypto;
    type RandProvider = RustCrypto;
    type StorageProvider = SqliteStorageProvider<EncryptedCodec, Connection>;

    fn storage(&self) -> &Self::StorageProvider {
        &self.storage
    }

    fn crypto(&self) -> &Self::CryptoProvider {
        &self.crypto
    }

    fn rand(&self) -> &Self::RandProvider {
        &self.crypto
    }
}

impl Drop for AndroidMlsProvider {
    fn drop(&mut self) {
        release_storage_key();
    }
}

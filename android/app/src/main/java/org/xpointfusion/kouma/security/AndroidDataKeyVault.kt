package org.xpointfusion.kouma.security

import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.AtomicFile
import java.io.File
import java.io.IOException
import java.nio.ByteBuffer
import java.security.GeneralSecurityException
import java.security.KeyStore
import javax.crypto.AEADBadTagException
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/**
 * Protège une clé de chiffrement de base (DEK) avec une clé AES non exportable
 * conservée dans Android Keystore.
 *
 * Cette classe protège la DEK utilisée par le codec AEAD SQLite Rust.
 * La DEK n'est fournie que temporairement au pont JNI.
 */
internal class AndroidDataKeyVault(private val privateDirectory: File) {
    private val alias = "org.xpointfusion.kouma.mls.database-wrap.v1"
    private val wrappedKeyFile = AtomicFile(File(privateDirectory, "mls-data-key.wrap"))

    /**
     * Fournit temporairement la DEK au composant appelant, puis efface le tableau.
     * Le bloc ne doit ni conserver la référence ni l'écrire dans un fichier/log.
     */
    fun <T> withDataKey(block: (ByteArray) -> T): T = synchronized(PROCESS_LOCK) {
        val dataKey = loadOrCreateDataKey()
        try {
            block(dataKey)
        } finally {
            dataKey.fill(0)
        }
    }

    private fun loadOrCreateDataKey(): ByteArray {
        val wrapped = wrappedKeyFile.baseFile
        val backup = File(wrapped.parentFile, "${wrapped.name}.bak")
        if (wrapped.exists() || backup.exists()) {
            // AtomicFile peut conserver .bak après une interruption : readFully restaure ce backup.
            return unwrap(wrappedKeyFile.readFully())
        }
        val hasExistingDatabase = privateDirectory.listFiles()?.any { file ->
            file.isFile &&
                ((file.name == "kouma-mls.sqlite") ||
                    (file.name.startsWith("kouma-mls-") && file.name.endsWith(".sqlite")))
        } == true
        if (hasExistingDatabase) {
            throw IOException("Une base MLS existe mais l'enveloppe de sa clé manque ; ouverture refusée.")
        }

        val dataKey = ByteArray(32)
        java.security.SecureRandom().nextBytes(dataKey)
        try {
            val encrypted = wrap(dataKey)
            val output = wrappedKeyFile.startWrite()
            try {
                output.write(encrypted)
                output.fd.sync()
                wrappedKeyFile.finishWrite(output)
            } catch (failure: Exception) {
                wrappedKeyFile.failWrite(output)
                throw failure
            }
            encrypted.fill(0)
            return dataKey
        } catch (failure: Exception) {
            dataKey.fill(0)
            throw failure
        }
    }

    private fun getOrCreateWrappingKey(): SecretKey {
        val keyStore = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        (keyStore.getKey(alias, null) as? SecretKey)?.let { return it }

        val generator = KeyGenerator.getInstance(
            KeyProperties.KEY_ALGORITHM_AES,
            "AndroidKeyStore"
        )
        generator.init(
            KeyGenParameterSpec.Builder(
                alias,
                KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT
            )
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256)
                .setRandomizedEncryptionRequired(true)
                .build()
        )
        return generator.generateKey()
    }

    private fun wrap(dataKey: ByteArray): ByteArray {
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE, getOrCreateWrappingKey())
        val iv = cipher.iv
        val encrypted = cipher.doFinal(dataKey)
        return ByteBuffer.allocate(1 + 4 + iv.size + encrypted.size)
            .put(FORMAT_VERSION)
            .putInt(iv.size)
            .put(iv)
            .put(encrypted)
            .array()
    }

    private fun unwrap(payload: ByteArray): ByteArray {
        try {
            val buffer = ByteBuffer.wrap(payload)
            require(buffer.remaining() >= 1 + 4 + MIN_IV_BYTES + GCM_TAG_BYTES) {
                "Enveloppe de clé MLS incomplète."
            }
            val version = buffer.get()
            require(version == FORMAT_VERSION) { "Version d'enveloppe MLS inconnue." }
            val ivLength = buffer.int
            require(ivLength in MIN_IV_BYTES..MAX_IV_BYTES && buffer.remaining() > ivLength + GCM_TAG_BYTES) {
                "Enveloppe de clé MLS invalide."
            }
            val iv = ByteArray(ivLength).also(buffer::get)
            val ciphertext = ByteArray(buffer.remaining()).also(buffer::get)
            val cipher = Cipher.getInstance("AES/GCM/NoPadding")
            cipher.init(Cipher.DECRYPT_MODE, getOrCreateWrappingKey(), GCMParameterSpec(128, iv))
            return cipher.doFinal(ciphertext).also {
                if (it.size != DATA_KEY_BYTES) {
                    it.fill(0)
                    throw GeneralSecurityException("Taille de clé MLS incorrecte.")
                }
            }
        } catch (failure: AEADBadTagException) {
            throw IOException("L'enveloppe de la clé MLS a été altérée : accès refusé.", failure)
        } catch (failure: GeneralSecurityException) {
            throw IOException("Impossible de récupérer la clé MLS depuis Android Keystore.", failure)
        } catch (failure: IllegalArgumentException) {
            throw IOException("Format de l'enveloppe de clé MLS invalide.", failure)
        }
    }

    private companion object {
        val PROCESS_LOCK = Any()
        const val FORMAT_VERSION: Byte = 1
        const val DATA_KEY_BYTES = 32
        const val MIN_IV_BYTES = 12
        const val MAX_IV_BYTES = 16
        const val GCM_TAG_BYTES = 16
    }
}

package org.xpointfusion.kouma

import java.io.File
import org.xpointfusion.kouma.security.AndroidDataKeyVault

/**
 * Déclarations JNI correspondant exactement aux fonctions exportées par native/mls.
 * La bibliothèque native kouma_mls est chargée depuis l'APK Android.
 */
internal object MlsNative {
    init {
        System.loadLibrary("kouma_mls")
    }

    external fun nativeCreate(identity: String, databasePath: String, dataKey: ByteArray): Long
    external fun nativeCreateKeyPackage(handle: Long): ByteArray
    external fun nativeSignerPublicKey(handle: Long): ByteArray
    external fun nativeCiphersuiteName(handle: Long): String
    external fun nativeDestroy(handle: Long)
}

/**
 * Enveloppe Kotlin à durée de vie contrôlée autour d'une session MLS native.
 *
 * Le moteur Android utilise SQLite et une DEK fournie temporairement par Android Keystore.
 * La validation sur appareil réel reste obligatoire avant toute mise en production.
 */
class MlsSession private constructor(
    private var nativeHandle: Long
) : AutoCloseable {

    val ciphersuiteName: String
        @Synchronized get() {
            checkOpen()
            return MlsNative.nativeCiphersuiteName(nativeHandle)
        }

    @Synchronized
    fun signerPublicKey(): ByteArray {
        checkOpen()
        return MlsNative.nativeSignerPublicKey(nativeHandle)
    }

    @Synchronized
    fun createPublicKeyPackage(): ByteArray {
        checkOpen()
        return MlsNative.nativeCreateKeyPackage(nativeHandle)
    }

    @Synchronized
    override fun close() {
        if (nativeHandle != 0L) {
            MlsNative.nativeDestroy(nativeHandle)
            nativeHandle = 0L
        }
    }

    private fun checkOpen() {
        check(nativeHandle != 0L) { "La session MLS KOUMA est déjà fermée." }
    }

    companion object {
        /**
         * privateDirectory doit être le noBackupFilesDir de l'application.
         * La DEK n'est exposée que le temps de l'appel JNI.
         */
        @JvmStatic
        fun create(identity: String, privateDirectory: File): MlsSession {
            require(identity.isNotBlank()) { "L'identité KOUMA est obligatoire." }
            require(privateDirectory.isDirectory) { "Le répertoire privé KOUMA est invalide." }
            val database = File(privateDirectory, "kouma-mls.sqlite")
            val handle = AndroidDataKeyVault(privateDirectory).withDataKey { key ->
                MlsNative.nativeCreate(identity, database.absolutePath, key)
            }
            check(handle != 0L) { "Impossible d'initialiser le moteur MLS KOUMA." }
            return MlsSession(handle)
        }
    }
}

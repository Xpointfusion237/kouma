package org.xpointfusion.kouma

import java.io.File
import java.security.MessageDigest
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
    external fun nativeCreateGroup(handle: Long): ByteArray
    external fun nativeLoadGroup(handle: Long, groupId: ByteArray)
    external fun nativeJoinGroup(handle: Long, welcome: ByteArray): ByteArray
    external fun nativeAddMember(handle: Long, keyPackage: ByteArray): ByteArray
    external fun nativeEncryptGroupMessage(handle: Long, plaintext: ByteArray): ByteArray
    external fun nativeProcessGroupMessage(handle: Long, message: ByteArray): ByteArray?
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

    /** Crée un groupe MLS et retourne son identifiant public TLS. */
    @Synchronized
    fun createGroup(): ByteArray {
        checkOpen()
        return MlsNative.nativeCreateGroup(nativeHandle)
    }

    /** Recharge un groupe depuis la base SQLite MLS chiffrée. */
    @Synchronized
    fun loadGroup(groupId: ByteArray) {
        checkOpen()
        require(groupId.isNotEmpty()) { "L'identifiant du groupe MLS est obligatoire." }
        MlsNative.nativeLoadGroup(nativeHandle, groupId)
    }

    /** Rejoint un groupe à partir du Welcome MLS privé de cet appareil. */
    @Synchronized
    fun joinGroup(welcome: ByteArray): ByteArray {
        checkOpen()
        require(welcome.isNotEmpty()) { "Le Welcome MLS est obligatoire." }
        return MlsNative.nativeJoinGroup(nativeHandle, welcome)
    }

    /** Ajoute un membre et retourne le paquet KMG1 contenant Commit + Welcome. */
    @Synchronized
    fun addMember(publicKeyPackage: ByteArray): ByteArray {
        checkOpen()
        require(publicKeyPackage.isNotEmpty()) { "Le KeyPackage public est obligatoire." }
        return MlsNative.nativeAddMember(nativeHandle, publicKeyPackage)
    }

    /** Chiffre un message applicatif pour le groupe actif. */
    @Synchronized
    fun encryptMessage(plaintext: ByteArray): ByteArray {
        checkOpen()
        require(plaintext.isNotEmpty()) { "Le message MLS ne peut pas être vide." }
        return MlsNative.nativeEncryptGroupMessage(nativeHandle, plaintext)
    }

    /** Retourne le texte déchiffré, ou null lorsqu'un commit/proposal a été traité. */
    @Synchronized
    fun processMessage(message: ByteArray): ByteArray? {
        checkOpen()
        require(message.isNotEmpty()) { "Le message MLS reçu est obligatoire." }
        return MlsNative.nativeProcessGroupMessage(nativeHandle, message)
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
            // Une base distincte par identité KOUMA évite qu'un changement de compte
            // ne réutilise l'état MLS d'un autre utilisateur sur le même téléphone.
            // Le nom de fichier ne révèle jamais l'identifiant d'origine.
            val fingerprint = MessageDigest.getInstance("SHA-256")
                .digest(identity.toByteArray(Charsets.UTF_8))
                .joinToString("") { it.toUByte().toString(16).padStart(2, '0') }
            val database = File(privateDirectory, "kouma-mls-$fingerprint.sqlite")
            val handle = AndroidDataKeyVault(privateDirectory).withDataKey { key ->
                MlsNative.nativeCreate(identity, database.absolutePath, key)
            }
            check(handle != 0L) { "Impossible d'initialiser le moteur MLS KOUMA." }
            return MlsSession(handle)
        }
    }
}

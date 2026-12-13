package org.xpointfusion.kouma

/**
 * Déclarations JNI correspondant exactement aux fonctions exportées par native/mls.
 * La bibliothèque sera chargée lorsque le binaire Android kouma_mls sera intégré.
 */
internal object MlsNative {
    init {
        System.loadLibrary("kouma_mls")
    }

    external fun nativeCreate(identity: String): Long
    external fun nativeCreateKeyPackage(handle: Long): ByteArray
    external fun nativeCiphersuiteName(handle: Long): String
    external fun nativeDestroy(handle: Long)
}

/**
 * Enveloppe Kotlin à durée de vie contrôlée autour d'une session MLS native.
 *
 * Important : le moteur Rust utilise encore son stockage mémoire par défaut.
 * Ne pas présenter cette version comme persistante ou prête pour la production.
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
        @JvmStatic
        fun create(identity: String): MlsSession {
            require(identity.isNotBlank()) { "L'identité KOUMA est obligatoire." }
            val handle = MlsNative.nativeCreate(identity)
            check(handle != 0L) { "Impossible d'initialiser le moteur MLS KOUMA." }
            return MlsSession(handle)
        }
    }
}

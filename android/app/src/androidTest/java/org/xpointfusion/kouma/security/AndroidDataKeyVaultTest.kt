package org.xpointfusion.kouma.security

import android.os.SystemClock
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import java.io.File
import java.io.IOException
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class AndroidDataKeyVaultTest {
    private fun freshDirectory(): File {
        val context = InstrumentationRegistry.getInstrumentation().targetContext
        return File(context.cacheDir, "mls-vault-test-${SystemClock.elapsedRealtimeNanos()}").apply {
            check(mkdirs())
        }
    }

    @Test
    fun keyIsStableAcrossVaultInstancesAndMemoryCopyIsCleared() {
        val directory = freshDirectory()
        try {
            val firstVault = AndroidDataKeyVault(directory)
            lateinit var observedReference: ByteArray
            val firstKey = firstVault.withDataKey { key ->
                observedReference = key
                key.copyOf()
            }

            assertEquals(32, firstKey.size)
            assertArrayEquals(ByteArray(32), observedReference)

            val secondKey = AndroidDataKeyVault(directory).withDataKey { it.copyOf() }
            assertArrayEquals(firstKey, secondKey)
            firstKey.fill(0)
            secondKey.fill(0)
        } finally {
            directory.deleteRecursively()
        }
    }

    @Test
    fun missingKeyEnvelopeDoesNotReplaceKeyForExistingDatabase() {
        val directory = freshDirectory()
        try {
            File(directory, "kouma-mls.sqlite").writeBytes(byteArrayOf(1, 2, 3))
            assertThrows(IOException::class.java) {
                AndroidDataKeyVault(directory).withDataKey { it.size }
            }
        } finally {
            directory.deleteRecursively()
        }
    }

    @Test
    fun alteredWrappedKeyIsRejected() {
        val directory = freshDirectory()
        try {
            AndroidDataKeyVault(directory).withDataKey { it.size }
            val envelope = File(directory, "mls-data-key.wrap")
            val bytes = envelope.readBytes()
            bytes[bytes.lastIndex] = (bytes.last().toInt() xor 0x01).toByte()
            envelope.writeBytes(bytes)

            assertThrows(IOException::class.java) {
                AndroidDataKeyVault(directory).withDataKey { it.size }
            }
        } finally {
            directory.deleteRecursively()
        }
    }
}

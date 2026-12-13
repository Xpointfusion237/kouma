package org.xpointfusion.kouma

import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import java.io.File
import java.nio.charset.StandardCharsets
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class MlsSessionPersistenceTest {
    @Test
    fun signingIdentitySurvivesEngineCloseAndReopen() {
        val context = InstrumentationRegistry.getInstrumentation().targetContext
        val directory = File(context.noBackupFilesDir, "mls-session-persistence-test").apply {
            deleteRecursively()
            check(mkdirs())
        }
        val identity = "kouma-android-persistence-test"

        val first = MlsSession.create(identity, directory)
        val firstPublicKey = first.signerPublicKey()
        assertTrue(first.createPublicKeyPackage().isNotEmpty())
        val groupId = first.createGroup()
        assertTrue(groupId.isNotEmpty())
        first.close()

        val second = MlsSession.create(identity, directory)
        val secondPublicKey = second.signerPublicKey()
        assertArrayEquals(firstPublicKey, secondPublicKey)
        assertTrue(second.createPublicKeyPackage().isNotEmpty())
        second.loadGroup(groupId)
        val encrypted = second.encryptMessage("KOUMA stockage MLS persistant".toByteArray(StandardCharsets.UTF_8))
        assertTrue(encrypted.isNotEmpty())
        assertFalse(String(encrypted, StandardCharsets.ISO_8859_1).contains("KOUMA stockage MLS persistant"))
        second.close()

        val database = File(directory, "kouma-mls.sqlite")
        assertTrue(database.isFile && database.length() > 0)
        val databaseText = String(database.readBytes(), StandardCharsets.ISO_8859_1)
        assertFalse(databaseText.contains(identity))
        directory.deleteRecursively()
    }
}

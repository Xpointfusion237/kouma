package org.xpointfusion.kouma

import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import java.io.File
import java.nio.charset.StandardCharsets
import java.security.MessageDigest
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class MlsSessionPersistenceTest {
    @Test
    fun twoAndroidIdentitiesExchangeEncryptedMessageAcrossRestarts() {
        val context = InstrumentationRegistry.getInstrumentation().targetContext
        val bobDirectory = File(context.noBackupFilesDir, "mls-bob-e2e-test").apply { deleteRecursively(); check(mkdirs()) }
        val aliceDirectory = File(context.noBackupFilesDir, "mls-alice-e2e-test").apply { deleteRecursively(); check(mkdirs()) }
        val plaintext = "KOUMA message confidentiel entre deux appareils".toByteArray(StandardCharsets.UTF_8)

        val bobFirst = MlsSession.create("kouma-e2e-bob", bobDirectory)
        val bobKeyPackage = bobFirst.createPublicKeyPackage()
        bobFirst.close()

        val aliceFirst = MlsSession.create("kouma-e2e-alice", aliceDirectory)
        val groupId = aliceFirst.createGroup()
        val invitation = aliceFirst.addMember(bobKeyPackage)
        assertArrayEquals(byteArrayOf('K'.code.toByte(), 'M'.code.toByte(), 'G'.code.toByte(), '1'.code.toByte()), invitation.copyOfRange(0, 4))
        val commitLength = java.nio.ByteBuffer.wrap(invitation, 4, 4).int
        val welcomeLengthOffset = 8 + commitLength
        val welcomeLength = java.nio.ByteBuffer.wrap(invitation, welcomeLengthOffset, 4).int
        val welcome = invitation.copyOfRange(welcomeLengthOffset + 4, welcomeLengthOffset + 4 + welcomeLength)
        assertEquals(invitation.size, welcomeLengthOffset + 4 + welcomeLength)
        aliceFirst.close()

        val bobAfterRestart = MlsSession.create("kouma-e2e-bob", bobDirectory)
        bobAfterRestart.joinGroup(welcome)
        val encrypted = bobAfterRestart.encryptMessage(plaintext)
        assertFalse(encrypted.isEmpty())
        bobAfterRestart.close()

        val aliceAfterRestart = MlsSession.create("kouma-e2e-alice", aliceDirectory)
        aliceAfterRestart.loadGroup(groupId)
        val decrypted = aliceAfterRestart.processMessage(encrypted)
        assertArrayEquals(plaintext, decrypted ?: error("Le message applicatif MLS n'a pas été déchiffré."))
        aliceAfterRestart.close()

        bobDirectory.deleteRecursively()
        aliceDirectory.deleteRecursively()
    }

    @Test
    fun twoIdentitiesKeepIndependentMlsDatabasesInOnePrivateDirectory() {
        val context = InstrumentationRegistry.getInstrumentation().targetContext
        val directory = File(context.noBackupFilesDir, "mls-multi-account-test").apply {
            deleteRecursively()
            check(mkdirs())
        }

        val alice = MlsSession.create("kouma-multi-account-alice", directory)
        val bob = MlsSession.create("kouma-multi-account-bob", directory)
        val aliceSigner = alice.signerPublicKey()
        val bobSigner = bob.signerPublicKey()
        assertFalse(aliceSigner.contentEquals(bobSigner))
        val aliceGroup = alice.createGroup()
        val bobGroup = bob.createGroup()
        alice.close()
        bob.close()

        val databases = directory.listFiles()?.filter {
            it.isFile && it.name.startsWith("kouma-mls-") && it.name.endsWith(".sqlite")
        }.orEmpty()
        assertEquals(2, databases.size)

        val aliceRestored = MlsSession.create("kouma-multi-account-alice", directory)
        val bobRestored = MlsSession.create("kouma-multi-account-bob", directory)
        aliceRestored.loadGroup(aliceGroup)
        bobRestored.loadGroup(bobGroup)
        assertTrue(aliceRestored.createPublicKeyPackage().isNotEmpty())
        assertTrue(bobRestored.createPublicKeyPackage().isNotEmpty())
        aliceRestored.close()
        bobRestored.close()
        directory.deleteRecursively()
    }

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

        val fingerprint = MessageDigest.getInstance("SHA-256")
            .digest(identity.toByteArray(StandardCharsets.UTF_8))
            .joinToString("") { it.toUByte().toString(16).padStart(2, '0') }
        val database = File(directory, "kouma-mls-$fingerprint.sqlite")
        assertTrue(database.isFile && database.length() > 0)
        val databaseText = String(database.readBytes(), StandardCharsets.ISO_8859_1)
        assertFalse(databaseText.contains(identity))
        directory.deleteRecursively()
    }
}

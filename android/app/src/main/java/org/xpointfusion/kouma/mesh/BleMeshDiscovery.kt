package org.xpointfusion.kouma.mesh

import android.Manifest
import android.annotation.SuppressLint
import android.bluetooth.BluetoothAdapter
import android.bluetooth.BluetoothDevice
import android.bluetooth.BluetoothManager
import android.bluetooth.le.AdvertiseCallback
import android.bluetooth.le.AdvertiseData
import android.bluetooth.le.AdvertiseSettings
import android.bluetooth.le.BluetoothLeAdvertiser
import android.bluetooth.le.BluetoothLeScanner
import android.bluetooth.le.ScanCallback
import android.bluetooth.le.ScanFilter
import android.bluetooth.le.ScanResult
import android.bluetooth.le.ScanSettings
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import android.os.ParcelUuid
import java.security.SecureRandom
import java.util.UUID

/**
 * First radio layer for KOUMA Mesh.
 *
 * This class advertises and discovers nearby KOUMA-capable devices without
 * exposing a phone number, account ID, device name, or stable hardware address.
 * It only exchanges a protocol marker and a short per-session random nonce.
 *
 * Discovery is not message transport: authenticated GATT exchange and relay
 * queues are deliberately separate follow-up layers.
 */
class BleMeshDiscovery(
    context: Context,
    private val listener: Listener
) {
    interface Listener {
        fun onPeerDiscovered(sessionNonce: ByteArray, rssi: Int)
        fun onRadioError(reason: String)
    }

    private val appContext = context.applicationContext
    private val bluetoothManager =
        appContext.getSystemService(Context.BLUETOOTH_SERVICE) as? BluetoothManager
    private val adapter: BluetoothAdapter?
        get() = bluetoothManager?.adapter

    private var advertiser: BluetoothLeAdvertiser? = null
    private var scanner: BluetoothLeScanner? = null
    private var advertising = false
    private var scanning = false
    // Avoid emitting the same nearby device on every BLE advertisement packet.
    private val lastPeerSeenAt = mutableMapOf<String, Long>()
    // Garde la référence Android éphémère pour une future connexion GATT.
    // L'adresse matérielle ne quitte jamais cette classe ni le pont JavaScript.
    private val discoveredDevices = mutableMapOf<String, SeenDevice>()

    private val sessionNonce = ByteArray(NONCE_LENGTH).also(SecureRandom()::nextBytes)

    private val advertiseCallback = object : AdvertiseCallback() {
        override fun onStartSuccess(settingsInEffect: AdvertiseSettings) {
            advertising = true
        }

        override fun onStartFailure(errorCode: Int) {
            advertising = false
            listener.onRadioError("BLE advertising failed (code $errorCode).")
        }
    }

    private val scanCallback = object : ScanCallback() {
        override fun onScanResult(callbackType: Int, result: ScanResult) {
            val payload = result.scanRecord
                ?.getServiceData(SERVICE_PARCEL_UUID)
                ?: return
            if (payload.size != PAYLOAD_LENGTH || payload[0] != PROTOCOL_VERSION) return

            val nonce = payload.copyOfRange(1, PAYLOAD_LENGTH)
            if (nonce.contentEquals(sessionNonce)) return
            val key = nonce.joinToString("") { "%02x".format(it) }
            val now = android.os.SystemClock.elapsedRealtime()
            discoveredDevices[key] = SeenDevice(result.device, now)
            val previous = lastPeerSeenAt[key]
            if (previous != null && now - previous < PEER_EVENT_INTERVAL_MS) return
            lastPeerSeenAt[key] = now
            listener.onPeerDiscovered(nonce, result.rssi)
        }

        override fun onScanFailed(errorCode: Int) {
            scanning = false
            listener.onRadioError("BLE scan failed (code $errorCode).")
        }
    }

    @SuppressLint("MissingPermission")
    fun start(): Boolean {
        if (!hasRequiredPermissions()) {
            listener.onRadioError("Nearby-device permissions have not been granted.")
            return false
        }

        val bluetoothAdapter = adapter
        if (bluetoothAdapter == null || !bluetoothAdapter.isEnabled) {
            listener.onRadioError("Bluetooth is unavailable or disabled.")
            return false
        }

        val bleAdvertiser = bluetoothAdapter.bluetoothLeAdvertiser
        val bleScanner = bluetoothAdapter.bluetoothLeScanner
        if (bleAdvertiser == null || bleScanner == null) {
            listener.onRadioError("This device does not support BLE advertising and scanning.")
            return false
        }

        advertiser = bleAdvertiser
        scanner = bleScanner

        val payload = byteArrayOf(PROTOCOL_VERSION) + sessionNonce
        val advertiseData = AdvertiseData.Builder()
            .setIncludeDeviceName(false)
            .setIncludeTxPowerLevel(false)
            .addServiceUuid(SERVICE_PARCEL_UUID)
            .addServiceData(SERVICE_PARCEL_UUID, payload)
            .build()

        val advertiseSettings = AdvertiseSettings.Builder()
            .setAdvertiseMode(AdvertiseSettings.ADVERTISE_MODE_LOW_POWER)
            .setTxPowerLevel(AdvertiseSettings.ADVERTISE_TX_POWER_LOW)
            .setConnectable(true)
            .setTimeout(0)
            .build()

        return try {
            bleAdvertiser.startAdvertising(
                advertiseSettings,
                advertiseData,
                advertiseCallback
            )
            val filter = ScanFilter.Builder()
                .setServiceUuid(SERVICE_PARCEL_UUID)
                .build()
            val scanSettings = ScanSettings.Builder()
                .setScanMode(ScanSettings.SCAN_MODE_LOW_POWER)
                .setReportDelay(0)
                .build()
            bleScanner.startScan(listOf(filter), scanSettings, scanCallback)
            scanning = true
            true
        } catch (security: SecurityException) {
            listener.onRadioError("Bluetooth permission was denied.")
            false
        } catch (error: IllegalStateException) {
            listener.onRadioError("Bluetooth radio is not ready.")
            false
        }
    }

    @SuppressLint("MissingPermission")
    fun stop() {
        if (hasRequiredPermissions()) {
            runCatching { scanner?.stopScan(scanCallback) }
            runCatching { advertiser?.stopAdvertising(advertiseCallback) }
        }
        scanning = false
        advertising = false
        lastPeerSeenAt.clear()
        discoveredDevices.clear()
        scanner = null
        advertiser = null
    }

    fun isRunning(): Boolean = scanning || advertising

    /** Résout un pair détecté récemment pour l'usage natif GATT uniquement. */
    @SuppressLint("MissingPermission")
    internal fun resolvePeer(sessionNonce: ByteArray): BluetoothDevice? {
        if (!hasRequiredPermissions() || sessionNonce.size != NONCE_LENGTH) return null
        val key = sessionNonce.joinToString("") { "%02x".format(it) }
        val seen = discoveredDevices[key] ?: return null
        val age = android.os.SystemClock.elapsedRealtime() - seen.lastSeenAt
        if (age < 0 || age > PEER_DEVICE_TTL_MS) {
            discoveredDevices.remove(key)
            return null
        }
        return seen.device
    }

    private fun hasRequiredPermissions(): Boolean {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) {
            return appContext.checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) ==
                PackageManager.PERMISSION_GRANTED
        }
        return appContext.checkSelfPermission(Manifest.permission.BLUETOOTH_SCAN) ==
            PackageManager.PERMISSION_GRANTED &&
            appContext.checkSelfPermission(Manifest.permission.BLUETOOTH_ADVERTISE) ==
            PackageManager.PERMISSION_GRANTED &&
            appContext.checkSelfPermission(Manifest.permission.BLUETOOTH_CONNECT) ==
            PackageManager.PERMISSION_GRANTED
    }

    private data class SeenDevice(
        val device: BluetoothDevice,
        val lastSeenAt: Long
    )

    companion object {
        private const val PROTOCOL_VERSION: Byte = 1
        private const val NONCE_LENGTH = 8
        private const val PAYLOAD_LENGTH = 1 + NONCE_LENGTH
        private const val PEER_EVENT_INTERVAL_MS = 10_000L
        private const val PEER_DEVICE_TTL_MS = 60_000L
        private val SERVICE_UUID: UUID =
            UUID.fromString("8b8f7a20-6f4d-4d8f-9b3a-4b4f554d4101")
        private val SERVICE_PARCEL_UUID = ParcelUuid(SERVICE_UUID)
    }
}

package org.xpointfusion.kouma.mesh

import android.Manifest
import android.app.Activity
import android.content.pm.PackageManager
import android.os.Build
import android.webkit.WebView
import androidx.webkit.WebMessageReplyProxy
import org.json.JSONObject

/**
 * Permission-aware owner of the BLE discovery lifecycle.
 * Discovery events are emitted to the trusted KOUMA WebView as DOM events.
 */
class BleMeshController(
    private val activity: Activity,
    private val webView: WebView
) {
    private var discovery: BleMeshDiscovery? = null
    private var pendingReply: WebMessageReplyProxy? = null
    private var pendingRequestId: String = ""

    fun start(reply: WebMessageReplyProxy, requestId: String) {
        if (discovery?.isRunning() == true) {
            respond(reply, requestId, true, JSONObject().put("state", "running"))
            return
        }

        val missing = requiredPermissions().filter {
            activity.checkSelfPermission(it) != PackageManager.PERMISSION_GRANTED
        }
        if (missing.isNotEmpty()) {
            pendingReply = reply
            pendingRequestId = requestId
            activity.requestPermissions(missing.toTypedArray(), PERMISSION_REQUEST)
            return
        }
        startAfterPermission(reply, requestId)
    }

    fun stop(reply: WebMessageReplyProxy, requestId: String) {
        discovery?.stop()
        discovery = null
        respond(reply, requestId, true, JSONObject().put("state", "stopped"))
    }

    fun status(reply: WebMessageReplyProxy, requestId: String) {
        respond(
            reply,
            requestId,
            true,
            JSONObject().put("state", if (discovery?.isRunning() == true) "running" else "stopped")
        )
    }

    fun onRequestPermissionsResult(requestCode: Int) {
        if (requestCode != PERMISSION_REQUEST) return
        val reply = pendingReply ?: return
        val requestId = pendingRequestId
        pendingReply = null
        pendingRequestId = ""
        val granted = requiredPermissions().all {
            activity.checkSelfPermission(it) == PackageManager.PERMISSION_GRANTED
        }
        if (granted) startAfterPermission(reply, requestId)
        else respond(reply, requestId, false, error = "Autorisation Bluetooth refusée.")
    }

    fun destroy() {
        discovery?.stop()
        discovery = null
        pendingReply = null
        pendingRequestId = ""
    }

    private fun startAfterPermission(reply: WebMessageReplyProxy, requestId: String) {
        val controller = BleMeshDiscovery(activity) { }
        val instance = object : BleMeshDiscovery.Listener {
            override fun onPeerDiscovered(sessionNonce: ByteArray, rssi: Int) {
                val nonceHex = sessionNonce.joinToString("") { "%02x".format(it) }
                val event = JSONObject()
                    .put("nonce", nonceHex)
                    .put("rssi", rssi)
                emitEvent("kouma:mesh-peer", event)
            }

            override fun onRadioError(reason: String) {
                emitEvent("kouma:mesh-error", JSONObject().put("message", reason))
            }
        }
        // Construct the discovery object with its event listener.
        val active = BleMeshDiscovery(activity, instance)
        if (active.start()) {
            discovery = active
            respond(reply, requestId, true, JSONObject().put("state", "starting"))
        } else {
            discovery = null
            respond(reply, requestId, false, error = "Impossible de démarrer la découverte Bluetooth.")
        }
    }

    private fun emitEvent(name: String, detail: JSONObject) {
        val safeName = if (name == "kouma:mesh-peer" || name == "kouma:mesh-error") name else return
        webView.post {
            webView.evaluateJavascript(
                "window.dispatchEvent(new CustomEvent('$safeName',{detail:$detail}));",
                null
            )
        }
    }

    private fun respond(
        reply: WebMessageReplyProxy,
        requestId: String,
        ok: Boolean,
        result: JSONObject? = null,
        error: String? = null
    ) {
        val response = JSONObject().put("id", requestId).put("ok", ok)
        if (result != null) response.put("result", result)
        if (error != null) response.put("error", error)
        runCatching { reply.postMessage(response.toString()) }
    }

    private fun requiredPermissions(): List<String> =
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            listOf(
                Manifest.permission.BLUETOOTH_SCAN,
                Manifest.permission.BLUETOOTH_ADVERTISE,
                Manifest.permission.BLUETOOTH_CONNECT
            )
        } else {
            listOf(Manifest.permission.ACCESS_FINE_LOCATION)
        }

    companion object {
        const val PERMISSION_REQUEST = 412
    }
}

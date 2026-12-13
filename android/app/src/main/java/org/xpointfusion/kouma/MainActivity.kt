package org.xpointfusion.kouma

import android.Manifest
import android.app.Activity
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.net.Uri
import android.os.Bundle
import android.view.ViewGroup
import android.webkit.PermissionRequest
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.ValueCallback
import android.webkit.WebViewClient
import androidx.webkit.WebMessageCompat
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import org.json.JSONObject

/**
 * Hôte Android de l'application KOUMA hébergée sur Cloudflare Pages.
 * Le seul accès natif accordé à la page pour l'instant concerne les appels
 * micro/caméra, après validation des permissions Android.
 */
class MainActivity : Activity() {
    private lateinit var webView: WebView
    private var pendingMediaRequest: PermissionRequest? = null
    private var pendingMediaResources: Array<String> = emptyArray()
    private var pendingFileChooser: ValueCallback<Array<Uri>>? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.statusBarColor = Color.rgb(26, 77, 143)

        webView = WebView(this).apply {
            layoutParams = ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
            settings.apply {
                javaScriptEnabled = true
                domStorageEnabled = true
                databaseEnabled = true
                cacheMode = WebSettings.LOAD_DEFAULT
                allowFileAccess = false
                allowContentAccess = false
                mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
                setSupportMultipleWindows(false)
                javaScriptCanOpenWindowsAutomatically = false
                safeBrowsingEnabled = true
            }
            webChromeClient = object : WebChromeClient() {
                override fun onShowFileChooser(
                    view: WebView?,
                    filePathCallback: ValueCallback<Array<Uri>>,
                    fileChooserParams: FileChooserParams
                ): Boolean {
                    pendingFileChooser?.onReceiveValue(null)
                    pendingFileChooser = filePathCallback
                    return try {
                        startActivityForResult(fileChooserParams.createIntent(), FILE_CHOOSER_REQUEST)
                        true
                    } catch (_: Exception) {
                        pendingFileChooser?.onReceiveValue(null)
                        pendingFileChooser = null
                        false
                    }
                }

                override fun onPermissionRequest(request: PermissionRequest) {
                    runOnUiThread { handleMediaPermissionRequest(request) }
                }

                override fun onPermissionRequestCanceled(request: PermissionRequest) {
                    if (pendingMediaRequest == request) clearPendingMediaRequest()
                }
            }
            webViewClient = object : WebViewClient() {
                override fun shouldOverrideUrlLoading(
                    view: WebView,
                    request: WebResourceRequest
                ): Boolean {
                    val uri = request.url
                    val isKoumaOrigin =
                        uri.scheme == "https" && uri.host == KOUMA_HOST

                    if (isKoumaOrigin) return false

                    if (uri.scheme == "https" || uri.scheme == "mailto" || uri.scheme == "tel") {
                        runCatching {
                            startActivity(Intent(Intent.ACTION_VIEW, uri))
                        }
                    }
                    return true
                }
            }
        }

        installNativeMessageBridge(webView)
        setContentView(webView)
        if (savedInstanceState == null) {
            webView.loadUrl(KOUMA_URL)
        } else {
            webView.restoreState(savedInstanceState)
        }
    }

    /**
     * Canal natif strictement limité à l'origine KOUMA officielle.
     * Seule la commande ping est autorisée à ce stade : aucune clé ni donnée MLS
     * n'est exposée avant la mise en place de la validation du JWT Supabase.
     */
    private fun installNativeMessageBridge(target: WebView) {
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) return

        WebViewCompat.addWebMessageListener(
            target,
            NATIVE_BRIDGE_NAME,
            setOf(NATIVE_ORIGIN_RULE)
        ) { _, message, sourceOrigin, isMainFrame, replyProxy ->
            val trustedOrigin = sourceOrigin.scheme == "https" &&
                sourceOrigin.host == KOUMA_HOST &&
                (sourceOrigin.port == -1 || sourceOrigin.port == 443)
            if (!isMainFrame || !trustedOrigin || message.type != WebMessageCompat.TYPE_STRING) {
                return@addWebMessageListener
            }
            val messageData = message.data ?: return@addWebMessageListener
            if (messageData.length > MAX_BRIDGE_MESSAGE_LENGTH) {
                return@addWebMessageListener
            }

            val response = runCatching {
                val request = JSONObject(messageData)
                val requestId = request.optString("id").take(MAX_BRIDGE_ID_LENGTH)
                if (request.optString("command") == "ping") {
                    JSONObject()
                        .put("id", requestId)
                        .put("ok", true)
                        .put("result", JSONObject()
                            .put("bridge", "ready")
                            .put("protocolVersion", BRIDGE_PROTOCOL_VERSION))
                } else {
                    JSONObject()
                        .put("id", requestId)
                        .put("ok", false)
                        .put("error", "Commande native non disponible.")
                }
            }.getOrElse {
                JSONObject().put("ok", false).put("error", "Message natif invalide.")
            }
            replyProxy.postMessage(response.toString())
        }
    }

    private fun handleMediaPermissionRequest(request: PermissionRequest) {
        if (request.origin.scheme != "https" || request.origin.host != KOUMA_HOST) {
            request.deny()
            return
        }

        val requested = request.resources.filter {
            it == PermissionRequest.RESOURCE_AUDIO_CAPTURE ||
                it == PermissionRequest.RESOURCE_VIDEO_CAPTURE
        }
        if (requested.isEmpty()) {
            request.deny()
            return
        }

        pendingMediaRequest?.deny()
        clearPendingMediaRequest()

        val missingPermissions = buildList {
            if (PermissionRequest.RESOURCE_AUDIO_CAPTURE in requested &&
                checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED
            ) add(Manifest.permission.RECORD_AUDIO)

            if (PermissionRequest.RESOURCE_VIDEO_CAPTURE in requested &&
                checkSelfPermission(Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED
            ) add(Manifest.permission.CAMERA)
        }

        if (missingPermissions.isEmpty()) {
            request.grant(requested.toTypedArray())
        } else {
            pendingMediaRequest = request
            pendingMediaResources = requested.toTypedArray()
            requestPermissions(missingPermissions.toTypedArray(), MEDIA_PERMISSION_REQUEST)
        }
    }

    @Deprecated("Deprecated in Android API 30; retained for Android 11 compatibility")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        if (requestCode == FILE_CHOOSER_REQUEST) {
            val callback = pendingFileChooser
            pendingFileChooser = null
            callback?.onReceiveValue(
                if (resultCode == RESULT_OK) WebChromeClient.FileChooserParams.parseResult(resultCode, data)
                else null
            )
            return
        }
        super.onActivityResult(requestCode, resultCode, data)
    }

    override fun onRequestPermissionsResult(
        requestCode: Int,
        permissions: Array<out String>,
        grantResults: IntArray
    ) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode != MEDIA_PERMISSION_REQUEST) return

        val request = pendingMediaRequest ?: return
        val allowed = pendingMediaResources.filter { resource ->
            when (resource) {
                PermissionRequest.RESOURCE_AUDIO_CAPTURE ->
                    checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED
                PermissionRequest.RESOURCE_VIDEO_CAPTURE ->
                    checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED
                else -> false
            }
        }

        if (allowed.isNotEmpty()) request.grant(allowed.toTypedArray()) else request.deny()
        clearPendingMediaRequest()
    }

    private fun clearPendingMediaRequest() {
        pendingMediaRequest = null
        pendingMediaResources = emptyArray()
    }

    override fun onSaveInstanceState(outState: Bundle) {
        webView.saveState(outState)
        super.onSaveInstanceState(outState)
    }

    @Deprecated("Deprecated in Android API 33; retained for Android 11 compatibility")
    override fun onBackPressed() {
        if (::webView.isInitialized && webView.canGoBack()) {
            webView.goBack()
        } else {
            super.onBackPressed()
        }
    }

    override fun onDestroy() {
        clearPendingMediaRequest()
        pendingFileChooser?.onReceiveValue(null)
        pendingFileChooser = null
        if (::webView.isInitialized) {
            webView.stopLoading()
            webView.loadUrl("about:blank")
            webView.removeAllViews()
            webView.destroy()
        }
        super.onDestroy()
    }

    private companion object {
        const val KOUMA_HOST = "kouma.pages.dev"
        const val KOUMA_URL = "https://kouma.pages.dev"
        const val NATIVE_BRIDGE_NAME = "koumaNative"
        const val NATIVE_ORIGIN_RULE = "https://kouma.pages.dev"
        const val BRIDGE_PROTOCOL_VERSION = 1
        const val MAX_BRIDGE_MESSAGE_LENGTH = 16_384
        const val MAX_BRIDGE_ID_LENGTH = 64
        const val MEDIA_PERMISSION_REQUEST = 410
        const val FILE_CHOOSER_REQUEST = 411
    }
}

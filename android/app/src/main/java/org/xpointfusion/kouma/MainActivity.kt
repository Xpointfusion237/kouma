package org.xpointfusion.kouma

import android.app.Activity
import android.os.Bundle
import android.view.Gravity
import android.widget.TextView

/**
 * Native Android host for future KOUMA device capabilities.
 * MLS persistence, Android Keystore and Mesh transport are not wired yet.
 */
class MainActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        val status = TextView(this).apply {
            text = "KOUMA\n\nSocle Android natif initialisé.\nLes fonctions Mesh et MLS seront intégrées après validation du stockage sécurisé."
            textSize = 18f
            gravity = Gravity.CENTER
            setPadding(32, 32, 32, 32)
        }

        setContentView(status)
    }
}

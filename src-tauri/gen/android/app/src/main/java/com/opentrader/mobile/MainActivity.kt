package com.opentrader.mobile

import android.os.Bundle
import android.webkit.JavascriptInterface
import android.webkit.WebView
import androidx.activity.enableEdgeToEdge
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat

class MainActivity : TauriActivity() {
  /**
   * What covers the page, in CSS pixels: "top,right,bottom,left,keyboard" (the system bars and the display cutout,
   * then the keyboard). The page is drawn edge to edge and older WebViews tell it the cutout only, so it reads the
   * sizes here (src/device.ts).
   */
  @Volatile private var insets = "0,0,0,0,0"

  override fun onCreate(savedInstanceState: Bundle?) {
    enableEdgeToEdge()
    super.onCreate(savedInstanceState)
  }

  override fun onWebViewCreate(webView: WebView) {
    webView.addJavascriptInterface(SystemBridge(), "OpenTraderSystem")
    ViewCompat.setOnApplyWindowInsetsListener(webView) { view, windowInsets ->
      val bars = windowInsets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
      val keyboard = windowInsets.getInsets(WindowInsetsCompat.Type.ime())
      val density = resources.displayMetrics.density
      insets = listOf(bars.top, bars.right, bars.bottom, bars.left, keyboard.bottom).joinToString(",") { (it / density).toString() }
      view.post { webView.evaluateJavascript("window.dispatchEvent(new Event('opentrader-insets'))", null) }
      windowInsets
    }
  }

  inner class SystemBridge {
    @JavascriptInterface
    fun insets(): String = insets

    /** The page's theme (it can differ from the system's): the system bars' icons are drawn to be read on it. */
    @JavascriptInterface
    fun setDarkTheme(dark: Boolean) {
      runOnUiThread {
        val controller = WindowCompat.getInsetsController(window, window.decorView)
        controller.isAppearanceLightStatusBars = !dark
        controller.isAppearanceLightNavigationBars = !dark
      }
    }
  }
}

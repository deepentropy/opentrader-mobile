package com.opentrader.mobile

import android.content.Intent
import android.os.Build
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

  /** The query of the address the browser came back on after a sign-in, until the page reads it (src/sign-in.ts). */
  @Volatile private var signInAnswer = ""
  private var page: WebView? = null

  /** Takes Android's launch screen away, while it is held over the page that is still loading (Android 12 and later). */
  private var removeLaunchScreen: (() -> Unit)? = null
  private var appDrawn = false
  private var darkTheme = false

  override fun onCreate(savedInstanceState: Bundle?) {
    enableEdgeToEdge()
    super.onCreate(savedInstanceState)
    // Dark icons on the white launch screen; the page then sets them for its own theme.
    systemBarIcons(darkTheme = false)
    // The logo stays until the page says the app is drawn: nothing blank is seen in between.
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      splashScreen.setOnExitAnimationListener { screen ->
        removeLaunchScreen = { screen.remove() }
        if (appDrawn) endLaunchScreen()
      }
    }
  }

  private fun endLaunchScreen() {
    appDrawn = true
    removeLaunchScreen?.invoke()
    removeLaunchScreen = null
    // Removing the launch screen can put back the icons it found.
    systemBarIcons(darkTheme)
  }

  private fun systemBarIcons(darkTheme: Boolean) {
    val controller = WindowCompat.getInsetsController(window, window.decorView)
    controller.isAppearanceLightStatusBars = !darkTheme
    controller.isAppearanceLightNavigationBars = !darkTheme
  }

  override fun onNewIntent(intent: Intent) {
    super.onNewIntent(intent)
    val address = intent.data ?: return
    if (address.scheme != "opentrader-mobile" || address.host != "signed-in") return
    signInAnswer = address.encodedQuery ?: return
    page?.evaluateJavascript("window.dispatchEvent(new Event('opentrader-signed-in'))", null)
  }

  override fun onWebViewCreate(webView: WebView) {
    page = webView
    webView.addJavascriptInterface(SystemBridge(), "OpenTraderSystem")
    AppUpdate.changed = { webView.post { webView.evaluateJavascript("window.dispatchEvent(new Event('opentrader-update'))", null) } }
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

    /** Given once. */
    @JavascriptInterface
    fun takeSignInAnswer(): String = signInAnswer.also { signInAnswer = "" }

    /** The app's own updates: where they are, as JSON, and the two things the page can ask (AppUpdate.kt). */
    @JavascriptInterface
    fun updateState(): String = AppUpdate.state

    @JavascriptInterface
    fun checkUpdate() = AppUpdate.check(applicationContext)

    @JavascriptInterface
    fun installUpdate() = AppUpdate.install(applicationContext)

    /** The page's theme (it can differ from the system's): the system bars' icons are drawn to be read on it. */
    @JavascriptInterface
    fun setDarkTheme(dark: Boolean) {
      runOnUiThread {
        darkTheme = dark
        systemBarIcons(dark)
      }
    }

    /** The app is in the page: the launch screen goes once the WebView has it on the screen. */
    @JavascriptInterface
    fun appDrawn() {
      runOnUiThread {
        page?.postVisualStateCallback(0, object : WebView.VisualStateCallback() {
          override fun onComplete(requestId: Long) = endLaunchScreen()
        })
      }
    }
  }
}

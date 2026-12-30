package com.opentrader.mobile

import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageInstaller
import android.net.Uri
import android.os.Build
import android.provider.Settings
import java.io.File
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest
import kotlin.concurrent.thread
import org.json.JSONObject

/**
 * The app's own updates. This repository's latest release holds the newest APK and `android.json`, which names it
 * (scripts/release.mjs); the nightly builds are pre-releases, never the latest. The page asks and shows (src/update.ts); nothing is installed without a tap here and
 * Android's own confirmation, and Android refuses an APK that is not signed with the installed app's key.
 */
object AppUpdate {
  private const val RELEASES = "https://github.com/deepentropy/opentrader-mobile/releases/"
  private const val MAX_APK = 300L * 1024 * 1024

  /** What the page shows, as JSON: `kind` is idle, checking, current, available, downloading, installing or error. */
  @Volatile var state = """{"kind":"idle"}"""
    private set
  /** Tells the page that [state] changed. */
  @Volatile var changed: () -> Unit = {}

  private class Release(val version: String, val code: Long, val file: String, val sha256: String, val size: Long)
  @Volatile private var release: Release? = null
  private var busy = false

  private fun set(kind: String, vararg more: Pair<String, Any>) {
    val json = JSONObject().put("kind", kind)
    release?.let { json.put("version", it.version) }
    for ((k, v) in more) json.put(k, v)
    state = json.toString()
    changed()
  }

  /** One job at a time, off the main thread; a failure is shown on the page. */
  @Synchronized
  private fun start(work: () -> Unit) {
    if (busy) return
    busy = true
    thread {
      try { work() } catch (e: Exception) { set("error", "message" to (if (e is Refused) e.message!! else "No connection to the update server.")) }
      finally { synchronized(this) { busy = false } }
    }
  }

  private class Refused(message: String) : Exception(message)

  fun check(context: Context) = start {
    release = null
    set("checking")
    val installed = context.packageManager.getPackageInfo(context.packageName, 0).let { if (Build.VERSION.SDK_INT >= 28) it.longVersionCode else @Suppress("DEPRECATION") it.versionCode.toLong() }
    val c = open("latest/download/android.json")
    try {
      // Nothing is released yet.
      if (c.responseCode == 404) return@start set("current")
      if (c.responseCode != 200) throw IOException("HTTP ${c.responseCode}")
      val found = try { read(JSONObject(c.inputStream.use { it.readBytes().decodeToString() })) } catch (e: org.json.JSONException) { throw Refused("The update could not be read.") }
      if (found.code <= installed) return@start set("current")
      release = found
      set("available")
    } finally { c.disconnect() }
  }

  private fun read(j: JSONObject): Release {
    val r = Release(j.getString("version"), j.getLong("versionCode"), j.getString("file"), j.getString("sha256").lowercase(), j.getLong("size"))
    val sound = r.version.matches(Regex("\\d+(\\.\\d+){1,3}")) && r.file.matches(Regex("[A-Za-z0-9_.-]+\\.apk")) && r.sha256.matches(Regex("[0-9a-f]{64}")) && r.size in 1..MAX_APK
    if (!sound) throw Refused("The update could not be read.")
    return r
  }

  fun install(context: Context) {
    val r = release ?: return
    if (!context.packageManager.canRequestPackageInstalls()) {
      set("available", "message" to "Allow OpenTrader to install updates, then come back and tap Install again.")
      context.startActivity(Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:${context.packageName}")).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
      return
    }
    start {
      val apk = File(context.cacheDir, "update.apk")
      try {
        download(r, apk)
        set("installing")
        commit(context, apk)
      } finally { apk.delete() }
    }
  }

  private fun download(r: Release, to: File) {
    set("downloading", "percent" to 0)
    val c = open("download/v${r.version}/${r.file}")
    try {
      if (c.responseCode != 200) throw IOException("HTTP ${c.responseCode}")
      val sha = MessageDigest.getInstance("SHA-256")
      var done = 0L
      var shown = 0L
      c.inputStream.use { input ->
        to.outputStream().use { out ->
          val buffer = ByteArray(1 shl 16)
          while (true) {
            val n = input.read(buffer)
            if (n < 0) break
            done += n
            if (done > r.size) throw Refused("The download is damaged. Try again.")
            out.write(buffer, 0, n)
            sha.update(buffer, 0, n)
            val percent = done * 100 / r.size
            if (percent != shown) { shown = percent; set("downloading", "percent" to percent) }
          }
        }
      }
      if (done != r.size || sha.digest().joinToString("") { "%02x".format(it) } != r.sha256) throw Refused("The download is damaged. Try again.")
    } finally { c.disconnect() }
  }

  private fun commit(context: Context, apk: File) {
    val installer = context.packageManager.packageInstaller
    // Left by an install that was not confirmed.
    installer.mySessions.forEach { runCatching { installer.abandonSession(it.sessionId) } }
    val params = PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL)
    params.setAppPackageName(context.packageName)
    params.setSize(apk.length())
    val id = installer.createSession(params)
    installer.openSession(id).use { session ->
      session.openWrite("app", 0, apk.length()).use { out ->
        apk.inputStream().use { it.copyTo(out) }
        session.fsync(out)
      }
      // The installer fills in its answer, so the intent has to be mutable; it names its receiver.
      val flags = PendingIntent.FLAG_UPDATE_CURRENT or (if (Build.VERSION.SDK_INT >= 31) PendingIntent.FLAG_MUTABLE else 0)
      session.commit(PendingIntent.getBroadcast(context, id, Intent(context, UpdateReceiver::class.java), flags).intentSender)
    }
  }

  /** Android's answer. After a success the app has been replaced, so only the others arrive here. */
  internal fun answered(context: Context, answer: Intent) {
    when (val status = answer.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE)) {
      PackageInstaller.STATUS_SUCCESS -> {}
      PackageInstaller.STATUS_PENDING_USER_ACTION -> {
        val confirm = if (Build.VERSION.SDK_INT >= 33) answer.getParcelableExtra(Intent.EXTRA_INTENT, Intent::class.java) else @Suppress("DEPRECATION") answer.getParcelableExtra(Intent.EXTRA_INTENT)
        confirm?.let { context.startActivity(it.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }
      }
      PackageInstaller.STATUS_FAILURE_ABORTED -> set("available")
      else -> set("error", "message" to "Android did not install the update ($status).")
    }
  }

  private fun open(path: String): HttpURLConnection = (URL(RELEASES + path).openConnection() as HttpURLConnection).apply {
    connectTimeout = 15_000
    readTimeout = 30_000
    useCaches = false
  }
}

class UpdateReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) = AppUpdate.answered(context, intent)
}

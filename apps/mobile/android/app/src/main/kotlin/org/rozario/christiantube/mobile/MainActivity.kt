package org.rozario.christiantube.mobile

import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.browser.customtabs.CustomTabColorSchemeParams
import androidx.browser.customtabs.CustomTabsIntent
import com.ryanheise.audioservice.AudioServiceActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel

class MainActivity : AudioServiceActivity() {
    companion object {
        private const val SHARE_CHANNEL = "org.rozario.christiantube/share"
        private const val CUSTOM_TABS_CHANNEL = "org.rozario.christiantube/custom_tabs"
    }

    private var shareChannel: MethodChannel? = null
    private var pendingSharedText: String? = null

    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        shareChannel = MethodChannel(
            flutterEngine.dartExecutor.binaryMessenger,
            SHARE_CHANNEL
        ).also { channel ->
            channel.setMethodCallHandler { call, result ->
                when (call.method) {
                    "getInitialSharedText" -> {
                        val text = pendingSharedText ?: extractSharedText(intent)
                        pendingSharedText = null
                        if (text != null) {
                            intent?.removeExtra(Intent.EXTRA_TEXT)
                        }
                        result.success(text)
                    }
                    else -> result.notImplemented()
                }
            }
        }
        MethodChannel(
            flutterEngine.dartExecutor.binaryMessenger,
            CUSTOM_TABS_CHANNEL
        ).setMethodCallHandler { call, result ->
            when (call.method) {
                "launchFreshCustomTab" -> {
                    val url = call.argument<String>("url")
                    val toolbarColor = call.argument<Number>("toolbarColor")?.toInt()
                    if (url.isNullOrBlank()) {
                        result.error("INVALID_ARGS", "Missing url", null)
                        return@setMethodCallHandler
                    }
                    try {
                        val builder = CustomTabsIntent.Builder()
                            .setUrlBarHidingEnabled(true)
                            .setShowTitle(true)
                            .setShareState(CustomTabsIntent.SHARE_STATE_ON)
                        if (toolbarColor != null) {
                            builder.setDefaultColorSchemeParams(
                                CustomTabColorSchemeParams.Builder()
                                    .setToolbarColor(toolbarColor)
                                    .build()
                            )
                        }
                        val customTabsIntent = builder.build()
                        customTabsIntent.intent.addFlags(
                            Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_MULTIPLE_TASK
                        )
                        customTabsIntent.launchUrl(this, Uri.parse(url))
                        result.success(true)
                    } catch (e: Exception) {
                        result.error("LAUNCH_ERROR", e.message, null)
                    }
                }
                else -> result.notImplemented()
            }
        }
        MethodChannel(
            flutterEngine.dartExecutor.binaryMessenger,
            ScreensaverActivity.CHANNEL_NAME
        ).setMethodCallHandler { call, result ->
            when (call.method) {
                "canDrawOverlays" -> {
                    result.success(Settings.canDrawOverlays(this))
                }
                "requestOverlayPermission" -> {
                    val intent = Intent(
                        Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                        Uri.parse("package:$packageName")
                    )
                    startActivity(intent)
                    result.success(true)
                }
                "openDreamSettings" -> {
                    val dreamIntent = Intent(Settings.ACTION_DREAM_SETTINGS)
                    if (dreamIntent.resolveActivity(packageManager) != null) {
                        startActivity(dreamIntent)
                    } else {
                        startActivity(Intent(Settings.ACTION_DISPLAY_SETTINGS))
                    }
                    result.success(true)
                }
                "startLockScreenService" -> {
                    val intent = Intent(this, LockScreenScreensaverService::class.java)
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                        startForegroundService(intent)
                    } else {
                        startService(intent)
                    }
                    result.success(true)
                }
                "stopLockScreenService" -> {
                    stopService(Intent(this, LockScreenScreensaverService::class.java))
                    result.success(true)
                }
                "isLockScreenServiceRunning" -> {
                    result.success(LockScreenScreensaverService.isRunning)
                }
                else -> result.notImplemented()
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        val text = extractSharedText(intent)
        if (text != null) {
            intent.removeExtra(Intent.EXTRA_TEXT)
            val channel = shareChannel
            if (channel != null) {
                channel.invokeMethod("onSharedText", text)
            } else {
                pendingSharedText = text
            }
        }
    }

    private fun extractSharedText(intent: Intent?): String? {
        if (intent == null || intent.action != Intent.ACTION_SEND) return null
        val extraText = intent.getCharSequenceExtra(Intent.EXTRA_TEXT)?.toString()?.trim()
        if (!extraText.isNullOrEmpty()) return extraText
        val clipText = intent.clipData
            ?.takeIf { it.itemCount > 0 }
            ?.getItemAt(0)
            ?.text
            ?.toString()
            ?.trim()
        return if (clipText.isNullOrEmpty()) null else clipText
    }
}

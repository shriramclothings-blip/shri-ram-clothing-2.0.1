package com.shivnoveltynx.business.data.local

import android.content.Context
import android.content.SharedPreferences
import androidx.security.crypto.EncryptedSharedPreferences
import androidx.security.crypto.MasterKey

class TokenStore(context: Context) {
    private val prefs: SharedPreferences = try {
        val masterKey = MasterKey.Builder(context)
            .setKeyScheme(MasterKey.KeyScheme.AES256_GCM)
            .build()
        EncryptedSharedPreferences.create(
            context,
            "snnx_secure_prefs",
            masterKey,
            EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
            EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM,
        )
    } catch (_: Exception) {
        context.getSharedPreferences("snnx_fallback_prefs", Context.MODE_PRIVATE)
    }

    var token: String?
        get() = prefs.getString("jwt_token", null)
        set(value) = prefs.edit().putString("jwt_token", value).apply()

    var staffName: String
        get() = prefs.getString("staff_name", "Admin") ?: "Admin"
        set(value) = prefs.edit().putString("staff_name", value).apply()

    var staffEmail: String
        get() = prefs.getString("staff_email", "") ?: ""
        set(value) = prefs.edit().putString("staff_email", value).apply()

    var staffRole: String
        get() = prefs.getString("staff_role", "") ?: ""
        set(value) = prefs.edit().putString("staff_role", value).apply()

    var printerMac: String?
        get() = prefs.getString("printer_mac", null)
        set(value) = prefs.edit().putString("printer_mac", value).apply()

    var printerDensity: Int
        get() = prefs.getInt("printer_density", 10)
        set(value) = prefs.edit().putInt("printer_density", value).apply()

    fun clearSession() {
        prefs.edit()
            .remove("jwt_token")
            .remove("staff_name")
            .remove("staff_email")
            .remove("staff_role")
            .apply()
    }
}

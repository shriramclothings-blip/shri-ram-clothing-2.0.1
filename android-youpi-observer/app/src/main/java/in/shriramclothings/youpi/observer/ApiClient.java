package in.shriramclothings.youpi.observer;

import android.content.Context;
import android.content.SharedPreferences;
import android.os.Build;
import android.util.Log;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;

/**
 * HTTP + HMAC-SHA256 client tailored specifically to the Shri Ram Clothings
 * backend (/api/youpi/observers/*).
 *
 * Signature Contract (must match backend/routes/youpi.js byte-for-byte):
 *   Header: X-Device-Id: <deviceId>
 *   Header: X-Timestamp: <epochMs>
 *   Header: X-Observer-Signature: sha256=<HMAC-SHA256(deviceSecret, rawJsonBody)>
 */
public class ApiClient {
    private static final String TAG = "SRYoupiApiClient";
    private static final String PREFS = "sr_youpi_observer_prefs";
    public static final String DEFAULT_BASE_URL = "https://shri-ram-clothing-2-0-1.onrender.com";

    private final SharedPreferences prefs;

    public static class ApiResult {
        public final boolean ok;
        public final int code;
        public final String body;
        public final String message;

        public ApiResult(boolean ok, int code, String body, String message) {
            this.ok = ok;
            this.code = code;
            this.body = body;
            this.message = message;
        }
    }

    public ApiClient(Context context) {
        this.prefs = context.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    public boolean isPaired() {
        String id = prefs.getString("device_id", null);
        String sec = prefs.getString("device_secret", null);
        return id != null && !id.isEmpty() && sec != null && !sec.isEmpty();
    }

    public String getBaseUrl() {
        return prefs.getString("base_url", DEFAULT_BASE_URL);
    }

    public String getEnrollUrl() {
        return prefs.getString("enroll_url", getBaseUrl() + "/api/youpi/observers/enroll");
    }

    public String getSmsUrl() {
        return prefs.getString("sms_url", getBaseUrl() + "/api/youpi/observers/sms");
    }

    public String getHeartbeatUrl() {
        return prefs.getString("heartbeat_url", getBaseUrl() + "/api/youpi/observers/heartbeat");
    }

    public String getDeviceId() {
        return prefs.getString("device_id", "");
    }

    public String getDeviceName() {
        return prefs.getString("device_name", Build.MANUFACTURER + " " + Build.MODEL);
    }

    public int getSentCount() {
        return prefs.getInt("sent_count", 0);
    }

    public int getMatchedCount() {
        return prefs.getInt("matched_count", 0);
    }

    public long getLastHeartbeatMs() {
        return prefs.getLong("last_heartbeat_ms", 0L);
    }

    public String getLogsText() {
        try {
            String raw = prefs.getString("logs_json", "[]");
            JSONArray arr = new JSONArray(raw);
            StringBuilder sb = new StringBuilder();
            for (int i = arr.length() - 1; i >= 0; i--) {
                if (sb.length() > 0) sb.append("\n");
                sb.append(arr.getString(i));
            }
            return sb.length() > 0 ? sb.toString() : "No activity recorded yet.";
        } catch (Exception e) {
            return "No activity recorded yet.";
        }
    }

    public synchronized void appendLog(String line) {
        try {
            String ts = new SimpleDateFormat("HH:mm:ss", Locale.getDefault()).format(new Date());
            JSONArray arr = new JSONArray(prefs.getString("logs_json", "[]"));
            arr.put("[" + ts + "] " + line);
            while (arr.length() > 35) {
                JSONArray trimmed = new JSONArray();
                for (int i = 1; i < arr.length(); i++) trimmed.put(arr.getString(i));
                arr = trimmed;
            }
            prefs.edit().putString("logs_json", arr.toString()).apply();
        } catch (Exception ignored) {}
    }

    public ApiResult enrollFromJson(String jsonPayload, String customDeviceName) {
        try {
            JSONObject obj = new JSONObject(jsonPayload.trim());
            String enrollUrl = obj.optString("enrollUrl", "").trim();
            String smsUrl = obj.optString("smsUrl", "").trim();
            String hbUrl = obj.optString("heartbeatUrl", "").trim();
            String secret = obj.optString("enrollmentSecret", "").trim();
            int bizId = obj.optInt("businessId", 1);
            if (enrollUrl.isEmpty() || secret.isEmpty()) {
                return new ApiResult(false, 400, "", "Invalid Pairing JSON: missing enrollUrl or enrollmentSecret.");
            }
            return enroll(enrollUrl, smsUrl, hbUrl, secret, bizId, customDeviceName);
        } catch (Exception e) {
            return new ApiResult(false, 400, "", "Invalid JSON format: " + e.getMessage());
        }
    }

    public ApiResult enroll(String baseUrlOrEnrollUrl, String smsUrl, String heartbeatUrl, String enrollmentSecret, int businessId, String deviceName) {
        String cleanEnroll = baseUrlOrEnrollUrl.trim().replaceAll("/+$", "");
        String baseUrl;
        if (cleanEnroll.endsWith("/api/youpi/observers/enroll")) {
            baseUrl = cleanEnroll.substring(0, cleanEnroll.length() - "/api/youpi/observers/enroll".length());
        } else {
            baseUrl = cleanEnroll;
            cleanEnroll = baseUrl + "/api/youpi/observers/enroll";
        }
        String finalSmsUrl = (smsUrl != null && !smsUrl.trim().isEmpty()) ? smsUrl.trim() : (baseUrl + "/api/youpi/observers/sms");
        String finalHbUrl = (heartbeatUrl != null && !heartbeatUrl.trim().isEmpty()) ? heartbeatUrl.trim() : (baseUrl + "/api/youpi/observers/heartbeat");
        String finalName = (deviceName != null && !deviceName.trim().isEmpty()) ? deviceName.trim() : (Build.MANUFACTURER + " " + Build.MODEL);

        try {
            JSONObject body = new JSONObject();
            body.put("enrollmentSecret", enrollmentSecret.trim());
            body.put("deviceName", finalName);
            body.put("deviceModel", Build.MANUFACTURER + " " + Build.MODEL + " (Android " + Build.VERSION.RELEASE + ")");
            body.put("businessId", businessId > 0 ? businessId : 1);

            ApiResult res = postJson(cleanEnroll, body.toString(), null, null, null, businessId);
            if (!res.ok) {
                appendLog("Pair failed (" + res.code + "): " + res.message);
                return res;
            }

            JSONObject json = new JSONObject(res.body);
            String deviceId = json.getString("deviceId");
            String deviceSecret = json.getString("deviceSecret");
            int resolvedBiz = json.optInt("businessId", businessId > 0 ? businessId : 1);

            prefs.edit()
                .putString("base_url", baseUrl)
                .putString("enroll_url", cleanEnroll)
                .putString("sms_url", finalSmsUrl)
                .putString("heartbeat_url", finalHbUrl)
                .putString("device_id", deviceId)
                .putString("device_secret", deviceSecret)
                .putString("device_name", finalName)
                .putInt("business_id", resolvedBiz)
                .putLong("last_heartbeat_ms", System.currentTimeMillis())
                .apply();

            appendLog("Paired! Device ID: " + deviceId);
            return new ApiResult(true, res.code, res.body, "Device paired successfully!");
        } catch (Exception e) {
            appendLog("Pair error: " + e.getMessage());
            return new ApiResult(false, 0, "", e.getMessage());
        }
    }

    public ApiResult sendHeartbeat() {
        if (!isPaired()) return new ApiResult(false, 401, "", "Device not paired");
        String deviceId = prefs.getString("device_id", "");
        String secret = prefs.getString("device_secret", "");
        int bizId = prefs.getInt("business_id", 1);
        try {
            JSONObject json = new JSONObject();
            json.put("deviceId", deviceId);
            json.put("timestamp", System.currentTimeMillis());
            json.put("model", Build.MODEL);
            String rawBody = json.toString();
            String ts = String.valueOf(System.currentTimeMillis());
            String sig = "sha256=" + hmacSha256Hex(rawBody.getBytes(StandardCharsets.UTF_8), secret);

            ApiResult res = postJson(getHeartbeatUrl(), rawBody, deviceId, ts, sig, bizId);
            if (res.ok) {
                prefs.edit().putLong("last_heartbeat_ms", System.currentTimeMillis()).apply();
            } else {
                appendLog("Heartbeat HTTP " + res.code);
            }
            return res;
        } catch (Exception e) {
            appendLog("Heartbeat err: " + e.getMessage());
            return new ApiResult(false, 0, "", e.getMessage());
        }
    }

    public ApiResult sendObservation(String source, String sender, String text, long timestampMs) {
        if (!isPaired()) return new ApiResult(false, 401, "", "Device not paired");
        String deviceId = prefs.getString("device_id", "");
        String secret = prefs.getString("device_secret", "");
        int bizId = prefs.getInt("business_id", 1);
        try {
            JSONObject json = new JSONObject();
            json.put("source", source != null ? source : "ANDROID_OBSERVER");
            json.put("sender", sender != null ? sender : "UNKNOWN");
            json.put("text", text != null ? text : "");
            json.put("timestamp", timestampMs > 0 ? timestampMs : System.currentTimeMillis());
            String rawBody = json.toString();
            String ts = String.valueOf(System.currentTimeMillis());
            String sig = "sha256=" + hmacSha256Hex(rawBody.getBytes(StandardCharsets.UTF_8), secret);

            ApiResult res = postJson(getSmsUrl(), rawBody, deviceId, ts, sig, bizId);
            if (res.ok) {
                int sent = prefs.getInt("sent_count", 0) + 1;
                SharedPreferences.Editor ed = prefs.edit().putInt("sent_count", sent).putLong("last_heartbeat_ms", System.currentTimeMillis());
                String tag = "Sent";
                try {
                    JSONObject parsed = new JSONObject(res.body);
                    if (parsed.optString("matchedOrderRef", "").length() > 0) {
                        ed.putInt("matched_count", prefs.getInt("matched_count", 0) + 1);
                        tag = "MATCHED #" + parsed.optString("matchedOrderRef");
                    } else if (parsed.optBoolean("duplicate", false)) {
                        tag = "Duplicate skipped";
                    } else if (parsed.optBoolean("parsed", false)) {
                        tag = "Parsed ₹" + parsed.optString("amount", "?") + " (unmatched)";
                    }
                } catch (Exception ignored) {}
                ed.apply();
                appendLog(source + " → " + tag);
            } else {
                appendLog(source + " FAILED (" + res.code + "): " + res.message);
            }
            return res;
        } catch (Exception e) {
            appendLog("Send err: " + e.getMessage());
            return new ApiResult(false, 0, "", e.getMessage());
        }
    }

    public void unpair() {
        prefs.edit().remove("device_id").remove("device_secret").apply();
        appendLog("Device unpaired.");
    }

    private ApiResult postJson(String urlString, String rawBody, String deviceId, String ts, String sigHeader, int businessId) {
        HttpURLConnection conn = null;
        try {
            URL url = new URL(urlString);
            conn = (HttpURLConnection) url.openConnection();
            conn.setRequestMethod("POST");
            conn.setRequestProperty("Content-Type", "application/json; charset=utf-8");
            conn.setRequestProperty("Accept", "application/json");
            conn.setRequestProperty("X-Business-Id", String.valueOf(businessId > 0 ? businessId : 1));
            conn.setConnectTimeout(15000);
            conn.setReadTimeout(15000);
            conn.setDoOutput(true);

            if (deviceId != null) conn.setRequestProperty("X-Device-Id", deviceId);
            if (ts != null) conn.setRequestProperty("X-Timestamp", ts);
            if (sigHeader != null) conn.setRequestProperty("X-Observer-Signature", sigHeader);

            byte[] bytes = rawBody.getBytes(StandardCharsets.UTF_8);
            try (OutputStream os = conn.getOutputStream()) {
                os.write(bytes, 0, bytes.length);
            }

            int code = conn.getResponseCode();
            InputStream is = (code >= 200 && code < 300) ? conn.getInputStream() : conn.getErrorStream();
            StringBuilder sb = new StringBuilder();
            if (is != null) {
                try (BufferedReader br = new BufferedReader(new InputStreamReader(is, StandardCharsets.UTF_8))) {
                    String line;
                    while ((line = br.readLine()) != null) sb.append(line);
                }
            }
            String resp = sb.toString();
            if (code >= 200 && code < 300) {
                return new ApiResult(true, code, resp, "OK");
            }
            String errMsg = resp;
            try {
                JSONObject eo = new JSONObject(resp);
                errMsg = eo.optString("message", eo.optString("error", resp));
            } catch (Exception ignored) {}
            return new ApiResult(false, code, resp, errMsg);
        } catch (Exception e) {
            Log.e(TAG, "POST failed: " + urlString + " -> " + e.getMessage());
            return new ApiResult(false, 0, "", e.getMessage());
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    public static String hmacSha256Hex(byte[] data, String key) throws Exception {
        Mac mac = Mac.getInstance("HmacSHA256");
        mac.init(new SecretKeySpec(key.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
        byte[] raw = mac.doFinal(data);
        StringBuilder hex = new StringBuilder(raw.length * 2);
        for (byte b : raw) hex.append(String.format("%02x", b));
        return hex.toString();
    }
}

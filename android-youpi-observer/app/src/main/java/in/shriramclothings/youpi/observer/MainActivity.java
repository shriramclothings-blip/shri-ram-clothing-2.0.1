package in.shriramclothings.youpi.observer;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.ComponentName;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.PowerManager;
import android.provider.Settings;
import android.text.InputType;
import android.text.TextUtils;
import android.view.Gravity;
import android.view.View;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;

import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

/**
 * Shri Ram Clothings — YouPI Payment Observer Native Android Dashboard.
 * Luxury Obsidian (#1A1A18) & Antique Gold (#C9A96E) theme.
 */
public class MainActivity extends Activity {
    private static final int REQ_SMS = 1001;
    private static final int REQ_NOTIF = 1002;

    private static final int C_BG = Color.parseColor("#121210");
    private static final int C_CARD = Color.parseColor("#1D1D1A");
    private static final int C_BORDER = Color.parseColor("#33312A");
    private static final int C_GOLD = Color.parseColor("#C9A96E");
    private static final int C_CREAM = Color.parseColor("#FAF9F6");
    private static final int C_MUTED = Color.parseColor("#9C968A");
    private static final int C_GREEN = Color.parseColor("#16A34A");
    private static final int C_RED = Color.parseColor("#DC2626");
    private static final int C_AMBER = Color.parseColor("#D97706");

    private ApiClient api;
    private Handler uiHandler;

    private TextView tvStatusBadge;
    private TextView tvDeviceId;
    private TextView tvHeartbeat;
    private TextView tvCounts;
    private TextView tvLogs;
    private TextView tvSmsPerm;
    private TextView tvNotifPerm;
    private TextView tvListenerPerm;
    private TextView tvBatteryPerm;
    private LinearLayout pairCard;
    private LinearLayout activeCard;
    private EditText etPairJson;
    private EditText etServerUrl;
    private EditText etEnrollSecret;
    private EditText etDeviceName;

    private final Runnable refreshTask = new Runnable() {
        @Override
        public void run() {
            refreshUi();
            uiHandler.postDelayed(this, 4000L);
        }
    };

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        api = new ApiClient(this);
        uiHandler = new Handler(Looper.getMainLooper());

        ScrollView scroll = new ScrollView(this);
        scroll.setBackgroundColor(C_BG);
        scroll.setFillViewport(true);

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setPadding(dp(16), dp(22), dp(16), dp(36));

        // ── Brand Header ──
        LinearLayout header = new LinearLayout(this);
        header.setOrientation(LinearLayout.VERTICAL);
        header.setPadding(dp(18), dp(20), dp(18), dp(18));
        header.setBackground(roundRect(C_CARD, C_GOLD, dp(16), 2));
        LinearLayout.LayoutParams hlp = matchWrap();
        hlp.bottomMargin = dp(14);
        header.setLayoutParams(hlp);

        TextView tvBrand = label("SHRI RAM CLOTHINGS", 20, C_CREAM, true);
        tvBrand.setTypeface(Typeface.SERIF, Typeface.BOLD);
        tvBrand.setLetterSpacing(0.08f);
        header.addView(tvBrand);

        TextView tvSub = label("YOUPI PAYMENT OBSERVER · v1.0", 11, C_GOLD, true);
        tvSub.setLetterSpacing(0.14f);
        tvSub.setPadding(0, dp(3), 0, dp(10));
        header.addView(tvSub);

        tvStatusBadge = label("CHECKING...", 11, C_CREAM, true);
        tvStatusBadge.setPadding(dp(12), dp(5), dp(12), dp(5));
        tvStatusBadge.setBackground(roundRect(C_AMBER, 0, dp(99), 0));
        LinearLayout.LayoutParams badgeLp = new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT
        );
        header.addView(tvStatusBadge, badgeLp);
        root.addView(header);

        // ── Active Paired Device Card ──
        activeCard = card();
        activeCard.addView(cardTitle("LIVE OBSERVER STATUS"));
        tvDeviceId = label("Device ID: —", 12, C_CREAM, false);
        tvHeartbeat = label("Last Heartbeat: —", 12, C_MUTED, false);
        tvCounts = label("Alerts Sent: 0  ·  Matched Orders: 0", 12, C_GOLD, true);
        tvHeartbeat.setPadding(0, dp(4), 0, dp(4));
        tvCounts.setPadding(0, dp(2), 0, dp(12));
        activeCard.addView(tvDeviceId);
        activeCard.addView(tvHeartbeat);
        activeCard.addView(tvCounts);

        LinearLayout btnRow1 = new LinearLayout(this);
        btnRow1.setOrientation(LinearLayout.HORIZONTAL);
        Button btnStart = goldBtn("Start Service", v -> startObserverService());
        Button btnHb = darkBtn("Test Heartbeat", v -> sendTestHeartbeat());
        btnRow1.addView(btnStart, weightLp(0, dp(6)));
        btnRow1.addView(btnHb, weightLp(dp(6), 0));
        activeCard.addView(btnRow1);

        LinearLayout btnRow2 = new LinearLayout(this);
        btnRow2.setOrientation(LinearLayout.HORIZONTAL);
        btnRow2.setPadding(0, dp(8), 0, 0);
        Button btnTestAlert = darkBtn("Test ₹1 Alert", v -> sendTestAlert());
        Button btnUnpair = dangerBtn("Unpair", v -> confirmUnpair());
        btnRow2.addView(btnTestAlert, weightLp(0, dp(6)));
        btnRow2.addView(btnUnpair, weightLp(dp(6), 0));
        activeCard.addView(btnRow2);
        root.addView(activeCard);

        // ── Pairing Card ──
        pairCard = card();
        pairCard.addView(cardTitle("PAIR WITH ADMIN PANEL"));
        TextView hint = label(
            "Open Admin Panel → Payment Settings → Observers & CSV Recon, generate pairing info, and paste the JSON OR enter your Enrollment Secret below.",
            12, C_MUTED, false
        );
        hint.setPadding(0, 0, 0, dp(10));
        pairCard.addView(hint);

        pairCard.addView(fieldLabel("Option A — Paste Pairing JSON"));
        etPairJson = inputBox("{\"enrollUrl\":\"...\",\"enrollmentSecret\":\"...\"}", true);
        pairCard.addView(etPairJson);

        Button btnPairJson = goldBtn("Pair Using JSON Payload", v -> pairWithJson());
        LinearLayout.LayoutParams pjLp = matchWrap();
        pjLp.topMargin = dp(8);
        pjLp.bottomMargin = dp(14);
        pairCard.addView(btnPairJson, pjLp);

        pairCard.addView(fieldLabel("Option B — Manual Setup"));
        etServerUrl = inputBox("Server URL", false);
        etServerUrl.setText(ApiClient.DEFAULT_BASE_URL);
        pairCard.addView(etServerUrl);

        etEnrollSecret = inputBox("Enrollment Secret (from Admin Panel)", false);
        LinearLayout.LayoutParams esLp = matchWrap();
        esLp.topMargin = dp(8);
        pairCard.addView(etEnrollSecret, esLp);

        etDeviceName = inputBox("Device Name (e.g. Store Billing Phone)", false);
        etDeviceName.setText(Build.MANUFACTURER + " " + Build.MODEL);
        LinearLayout.LayoutParams dnLp = matchWrap();
        dnLp.topMargin = dp(8);
        pairCard.addView(etDeviceName, dnLp);

        Button btnPairManual = darkBtn("Pair Device Manually", v -> pairManually());
        LinearLayout.LayoutParams pmLp = matchWrap();
        pmLp.topMargin = dp(10);
        pairCard.addView(btnPairManual, pmLp);
        root.addView(pairCard);

        // ── Permissions Checklist Card ──
        LinearLayout permCard = card();
        permCard.addView(cardTitle("REQUIRED ANDROID PERMISSIONS"));
        tvSmsPerm = permRow(permCard, "Bank SMS Capture (RECEIVE_SMS / READ_SMS)", v -> requestSmsPermissions());
        tvNotifPerm = permRow(permCard, "Ongoing Status Notification (Android 13+)", v -> requestNotifPermission());
        tvListenerPerm = permRow(permCard, "UPI App Notification Listener Access", v -> openNotificationListenerSettings());
        tvBatteryPerm = permRow(permCard, "Unrestricted Battery (Disable Optimization)", v -> openBatterySettings());
        root.addView(permCard);

        // ── Live Log Card ──
        LinearLayout logCard = card();
        logCard.addView(cardTitle("LIVE ACTIVITY LOG"));
        tvLogs = label("No activity recorded yet.", 11, C_CREAM, false);
        tvLogs.setTypeface(Typeface.MONOSPACE);
        tvLogs.setBackground(roundRect(Color.parseColor("#11110F"), C_BORDER, dp(10), 1));
        tvLogs.setPadding(dp(12), dp(10), dp(12), dp(10));
        logCard.addView(tvLogs);
        root.addView(logCard);

        scroll.addView(root);
        setContentView(scroll);

        if (api.isPaired() && !ForegroundService.isRunning) {
            startObserverService();
        }
        refreshUi();
    }

    @Override
    protected void onResume() {
        super.onResume();
        refreshUi();
        uiHandler.removeCallbacks(refreshTask);
        uiHandler.post(refreshTask);
    }

    @Override
    protected void onPause() {
        uiHandler.removeCallbacks(refreshTask);
        super.onPause();
    }

    private void refreshUi() {
        boolean paired = api.isPaired();
        activeCard.setVisibility(paired ? View.VISIBLE : View.GONE);
        pairCard.setVisibility(paired ? View.GONE : View.VISIBLE);

        if (paired) {
            tvStatusBadge.setText(ForegroundService.isRunning ? "● OBSERVER ACTIVE" : "● PAIRED (START SERVICE)");
            tvStatusBadge.setBackground(roundRect(ForegroundService.isRunning ? C_GREEN : C_AMBER, 0, dp(99), 0));
            tvDeviceId.setText("Device ID: " + api.getDeviceId());
            long hb = api.getLastHeartbeatMs();
            String hbStr = hb > 0 ? new SimpleDateFormat("dd MMM HH:mm:ss", Locale.getDefault()).format(new Date(hb)) : "Never";
            tvHeartbeat.setText("Last Heartbeat: " + hbStr);
            tvCounts.setText("Alerts Sent: " + api.getSentCount() + "  ·  Matched Orders: " + api.getMatchedCount());
        } else {
            tvStatusBadge.setText("● NOT PAIRED");
            tvStatusBadge.setBackground(roundRect(C_RED, 0, dp(99), 0));
        }

        boolean smsOk = checkSelfPermission(Manifest.permission.RECEIVE_SMS) == PackageManager.PERMISSION_GRANTED;
        boolean notifOk = Build.VERSION.SDK_INT < 33 || checkSelfPermission("android.permission.POST_NOTIFICATIONS") == PackageManager.PERMISSION_GRANTED;
        boolean listenerOk = isNotificationServiceEnabled();
        boolean batteryOk = isIgnoringBatteryOptimizations();

        updatePermBadge(tvSmsPerm, smsOk);
        updatePermBadge(tvNotifPerm, notifOk);
        updatePermBadge(tvListenerPerm, listenerOk);
        updatePermBadge(tvBatteryPerm, batteryOk);

        tvLogs.setText(api.getLogsText());
    }

    private void pairWithJson() {
        String raw = etPairJson.getText().toString().trim();
        if (raw.isEmpty()) {
            toast("Paste the Pairing JSON from Admin Panel first");
            return;
        }
        toast("Pairing device...");
        new Thread(() -> {
            ApiClient.ApiResult res = api.enrollFromJson(raw, etDeviceName.getText().toString());
            runOnUiThread(() -> {
                if (res.ok) {
                    toast("Device paired! Starting observer service...");
                    startObserverService();
                    refreshUi();
                } else {
                    toast("Pair failed: " + res.message);
                }
            });
        }).start();
    }

    private void pairManually() {
        String url = etServerUrl.getText().toString().trim();
        String secret = etEnrollSecret.getText().toString().trim();
        String name = etDeviceName.getText().toString().trim();
        if (url.isEmpty() || secret.isEmpty()) {
            toast("Enter Server URL and Enrollment Secret");
            return;
        }
        toast("Pairing device...");
        new Thread(() -> {
            ApiClient.ApiResult res = api.enroll(url, "", "", secret, 1, name);
            runOnUiThread(() -> {
                if (res.ok) {
                    toast("Paired successfully!");
                    startObserverService();
                    refreshUi();
                } else {
                    toast("Pair failed: " + res.message);
                }
            });
        }).start();
    }

    private void startObserverService() {
        if (!api.isPaired()) {
            toast("Pair device first");
            return;
        }
        Intent svc = new Intent(this, ForegroundService.class);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            startForegroundService(svc);
        } else {
            startService(svc);
        }
        api.appendLog("Foreground observer service started");
        toast("Observer service running 24/7");
        refreshUi();
    }

    private void sendTestHeartbeat() {
        new Thread(() -> {
            ApiClient.ApiResult res = api.sendHeartbeat();
            runOnUiThread(() -> {
                toast(res.ok ? "Heartbeat OK (Green in Admin!)" : "Heartbeat failed: " + res.message);
                refreshUi();
            });
        }).start();
    }

    private void sendTestAlert() {
        new Thread(() -> {
            String sample = "Rs. 1.00 credited to A/c XX0001 by UPI Ref No 999999999999 from test@okaxis. Avl Bal Rs. 100.00";
            ApiClient.ApiResult res = api.sendObservation("ANDROID_OBSERVER", "SR-TEST", sample, System.currentTimeMillis());
            runOnUiThread(() -> {
                toast(res.ok ? "Test alert sent! Check Admin → Observations." : "Failed: " + res.message);
                refreshUi();
            });
        }).start();
    }

    private void confirmUnpair() {
        new AlertDialog.Builder(this)
            .setTitle("Unpair Device?")
            .setMessage("This stops sending bank SMS alerts to Shri Ram Clothings until paired again.")
            .setPositiveButton("Unpair", (d, w) -> {
                stopService(new Intent(this, ForegroundService.class));
                api.unpair();
                refreshUi();
            })
            .setNegativeButton("Cancel", null)
            .show();
    }

    private void requestSmsPermissions() {
        requestPermissions(new String[]{Manifest.permission.RECEIVE_SMS, Manifest.permission.READ_SMS}, REQ_SMS);
    }

    private void requestNotifPermission() {
        if (Build.VERSION.SDK_INT >= 33) {
            requestPermissions(new String[]{"android.permission.POST_NOTIFICATIONS"}, REQ_NOTIF);
        } else {
            toast("Already allowed on this Android version");
        }
    }

    private void openNotificationListenerSettings() {
        try {
            startActivity(new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS));
            toast("Enable 'SR YouPI Payment Observer'");
        } catch (Exception e) {
            toast("Open Settings → Notification Access manually");
        }
    }

    private void openBatterySettings() {
        try {
            Intent i = new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS);
            i.setData(Uri.parse("package:" + getPackageName()));
            startActivity(i);
        } catch (Exception e) {
            try { startActivity(new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS)); }
            catch (Exception ignored) {}
        }
    }

    private boolean isNotificationServiceEnabled() {
        String flat = Settings.Secure.getString(getContentResolver(), "enabled_notification_listeners");
        if (TextUtils.isEmpty(flat)) return false;
        ComponentName cn = new ComponentName(this, PaymentNotificationListenerService.class);
        return flat.contains(cn.flattenToString());
    }

    private boolean isIgnoringBatteryOptimizations() {
        try {
            PowerManager pm = (PowerManager) getSystemService(POWER_SERVICE);
            return pm != null && pm.isIgnoringBatteryOptimizations(getPackageName());
        } catch (Exception e) {
            return false;
        }
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        refreshUi();
    }

    // ── UI Helpers ──
    private LinearLayout card() {
        LinearLayout ll = new LinearLayout(this);
        ll.setOrientation(LinearLayout.VERTICAL);
        ll.setPadding(dp(16), dp(14), dp(16), dp(16));
        ll.setBackground(roundRect(C_CARD, C_BORDER, dp(14), 1));
        LinearLayout.LayoutParams lp = matchWrap();
        lp.bottomMargin = dp(12);
        ll.setLayoutParams(lp);
        return ll;
    }

    private TextView cardTitle(String text) {
        TextView tv = label(text, 11, C_GOLD, true);
        tv.setLetterSpacing(0.12f);
        tv.setPadding(0, 0, 0, dp(10));
        return tv;
    }

    private TextView fieldLabel(String text) {
        TextView tv = label(text, 11, C_CREAM, true);
        tv.setPadding(0, 0, 0, dp(5));
        return tv;
    }

    private TextView label(String text, float sp, int color, boolean bold) {
        TextView tv = new TextView(this);
        tv.setText(text);
        tv.setTextSize(sp);
        tv.setTextColor(color);
        if (bold) tv.setTypeface(null, Typeface.BOLD);
        return tv;
    }

    private EditText inputBox(String hint, boolean multiline) {
        EditText et = new EditText(this);
        et.setHint(hint);
        et.setHintTextColor(C_MUTED);
        et.setTextColor(C_CREAM);
        et.setTextSize(12.5f);
        et.setBackground(roundRect(Color.parseColor("#11110F"), C_BORDER, dp(9), 1));
        et.setPadding(dp(12), dp(10), dp(12), dp(10));
        if (multiline) {
            et.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_MULTI_LINE);
            et.setMinLines(3);
            et.setGravity(Gravity.TOP | Gravity.START);
        } else {
            et.setSingleLine(true);
        }
        return et;
    }

    private TextView permRow(LinearLayout parent, String title, View.OnClickListener onClick) {
        LinearLayout row = new LinearLayout(this);
        row.setOrientation(LinearLayout.HORIZONTAL);
        row.setGravity(Gravity.CENTER_VERTICAL);
        row.setPadding(dp(10), dp(10), dp(10), dp(10));
        row.setBackground(roundRect(Color.parseColor("#151513"), C_BORDER, dp(9), 1));
        LinearLayout.LayoutParams rlp = matchWrap();
        rlp.bottomMargin = dp(8);
        row.setLayoutParams(rlp);
        row.setOnClickListener(onClick);

        TextView tvTitle = label(title, 12, C_CREAM, false);
        LinearLayout.LayoutParams tlp = new LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f);
        row.addView(tvTitle, tlp);

        TextView badge = label("FIX", 10, C_CREAM, true);
        badge.setPadding(dp(9), dp(4), dp(9), dp(4));
        row.addView(badge);

        parent.addView(row);
        return badge;
    }

    private void updatePermBadge(TextView badge, boolean ok) {
        badge.setText(ok ? "✓ OK" : "ENABLE");
        badge.setBackground(roundRect(ok ? C_GREEN : C_AMBER, 0, dp(99), 0));
    }

    private Button goldBtn(String text, View.OnClickListener l) {
        Button b = new Button(this);
        b.setText(text);
        b.setAllCaps(false);
        b.setTextColor(Color.parseColor("#1A1A18"));
        b.setTextSize(12.5f);
        b.setTypeface(null, Typeface.BOLD);
        b.setBackground(roundRect(C_GOLD, 0, dp(9), 0));
        b.setOnClickListener(l);
        return b;
    }

    private Button darkBtn(String text, View.OnClickListener l) {
        Button b = new Button(this);
        b.setText(text);
        b.setAllCaps(false);
        b.setTextColor(C_CREAM);
        b.setTextSize(12.5f);
        b.setTypeface(null, Typeface.BOLD);
        b.setBackground(roundRect(Color.parseColor("#2A2A26"), C_BORDER, dp(9), 1));
        b.setOnClickListener(l);
        return b;
    }

    private Button dangerBtn(String text, View.OnClickListener l) {
        Button b = new Button(this);
        b.setText(text);
        b.setAllCaps(false);
        b.setTextColor(C_CREAM);
        b.setTextSize(12.5f);
        b.setTypeface(null, Typeface.BOLD);
        b.setBackground(roundRect(C_RED, 0, dp(9), 0));
        b.setOnClickListener(l);
        return b;
    }

    private GradientDrawable roundRect(int fill, int stroke, float radius, int strokePx) {
        GradientDrawable d = new GradientDrawable();
        d.setColor(fill);
        d.setCornerRadius(radius);
        if (strokePx > 0) d.setStroke(strokePx, stroke);
        return d;
    }

    private LinearLayout.LayoutParams matchWrap() {
        return new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT
        );
    }

    private LinearLayout.LayoutParams weightLp(int left, int right) {
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f);
        lp.leftMargin = left;
        lp.rightMargin = right;
        return lp;
    }

    private int dp(int v) {
        return Math.round(v * getResources().getDisplayMetrics().density);
    }

    private void toast(String msg) {
        Toast.makeText(this, msg, Toast.LENGTH_SHORT).show();
    }
}

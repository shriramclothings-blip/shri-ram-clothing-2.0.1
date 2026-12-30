package in.shriramclothings.youpi.observer;

import android.app.Notification;
import android.os.Bundle;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;
import android.util.Log;

import java.util.Arrays;
import java.util.HashSet;
import java.util.Set;

/**
 * Listens exclusively to verified Indian banking, UPI, and messaging apps
 * (allowlist synced from YouPI-PG V2 packages/common/src/upi-providers.js).
 */
public class PaymentNotificationListenerService extends NotificationListenerService {
    private static final String TAG = "SRNotifListener";
    private ApiClient apiClient;

    private static final Set<String> ALLOWED_PACKAGES = new HashSet<>(Arrays.asList(
        "com.axis.mobile",
        "com.bankofbaroda.mconnect",
        "com.bankofbaroda.upi",
        "com.canarabank.mobility",
        "com.csam.icici.bank.imobile",
        "com.dreamplug.androidapp",
        "com.epifi.paisa",
        "com.fampay.in",
        "com.fedmobile",
        "com.fisglobal.bandhanupi.app",
        "com.freecharge.android",
        "com.google.android.apps.messaging",
        "com.google.android.apps.nbu.paisa.user",
        "com.hdfcbank.payzapp",
        "com.icicibank.pockets",
        "com.idfcfirstbank.optimus",
        "com.infrasoft.uboi",
        "com.infrasofttech.indianbank",
        "com.mgs.induspsp",
        "com.mobikwik_new",
        "com.msf.kbank.mobile",
        "com.myairtelapp",
        "com.nextbillion.groww",
        "com.phonepe.app",
        "com.samsung.android.messaging",
        "com.samsung.android.spay",
        "com.sbi.lotusintouch",
        "com.sbi.upi",
        "com.snapwork.hdfc",
        "com.tatadigital.tcp",
        "com.truecaller",
        "com.upi.axispay",
        "in.amazon.mshop.android.shopping",
        "in.gokiwi.kiwitpap",
        "in.org.npci.upiapp",
        "indwin.c3.shareapp",
        "money.jupiter",
        "net.one97.paytm"
    ));

    @Override
    public void onCreate() {
        super.onCreate();
        apiClient = new ApiClient(this);
    }

    @Override
    public void onNotificationPosted(StatusBarNotification sbn) {
        if (sbn == null || apiClient == null || !apiClient.isPaired()) return;
        final String pkg = sbn.getPackageName();
        if (pkg == null || !ALLOWED_PACKAGES.contains(pkg)) return;

        Notification n = sbn.getNotification();
        if (n == null || n.extras == null) return;
        Bundle extras = n.extras;

        CharSequence titleCs = extras.getCharSequence(Notification.EXTRA_TITLE);
        CharSequence textCs = extras.getCharSequence(Notification.EXTRA_TEXT);
        CharSequence bigCs = extras.getCharSequence(Notification.EXTRA_BIG_TEXT);

        String title = titleCs != null ? titleCs.toString() : "";
        String text = textCs != null ? textCs.toString() : "";
        if (bigCs != null && bigCs.length() > text.length()) text = bigCs.toString();

        final String combined = (title + " " + text).trim();
        String lower = combined.toLowerCase();
        if (!lower.contains("received") && !lower.contains("credited") && !lower.contains("deposit") && !lower.contains("paid you")) {
            return;
        }
        if (lower.contains("debited") && !lower.contains("credited")) return;

        // Avoid forwarding non-monetary notifications
        if (!lower.contains("rs") && !lower.contains("inr") && !combined.contains("₹")) return;

        Log.i(TAG, "Captured credit notification from " + pkg);
        final long ts = sbn.getPostTime() > 0 ? sbn.getPostTime() : System.currentTimeMillis();
        new Thread(() -> apiClient.sendObservation("ANDROID_OBSERVER", pkg, combined, ts)).start();
    }
}

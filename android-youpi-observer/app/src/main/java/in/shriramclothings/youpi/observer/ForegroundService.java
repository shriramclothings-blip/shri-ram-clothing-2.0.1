package in.shriramclothings.youpi.observer;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;

/**
 * 24/7 Foreground Heartbeat Service (Android 8 - 14+ compliant).
 * Sends signed heartbeats every 60 seconds so the Shri Ram Clothings
 * Admin Panel & Checkout Modal show live GREEN observer health.
 */
public class ForegroundService extends Service {
    public static final String CHANNEL_ID = "sr_youpi_observer_channel";
    private static final int NOTIF_ID = 4042;
    private static final long HEARTBEAT_INTERVAL_MS = 60_000L;

    public static volatile boolean isRunning = false;

    private ApiClient apiClient;
    private Handler handler;
    private PowerManager.WakeLock wakeLock;

    private final Runnable heartbeatTask = new Runnable() {
        @Override
        public void run() {
            if (apiClient != null && apiClient.isPaired()) {
                new Thread(() -> apiClient.sendHeartbeat()).start();
            }
            if (handler != null) {
                handler.postDelayed(this, HEARTBEAT_INTERVAL_MS);
            }
        }
    };

    @Override
    public void onCreate() {
        super.onCreate();
        apiClient = new ApiClient(this);
        handler = new Handler(Looper.getMainLooper());
        createNotificationChannel();
        try {
            PowerManager pm = (PowerManager) getSystemService(POWER_SERVICE);
            if (pm != null) {
                wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "SRYoupiObserver::HeartbeatLock");
                wakeLock.acquire(10 * 60 * 1000L);
            }
        } catch (Exception ignored) {}
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        Notification notif = buildNotification("Monitoring bank SMS & UPI notifications");
        if (Build.VERSION.SDK_INT >= 34) {
            startForeground(NOTIF_ID, notif, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC);
        } else {
            startForeground(NOTIF_ID, notif);
        }
        isRunning = true;
        handler.removeCallbacks(heartbeatTask);
        handler.post(heartbeatTask);
        return START_STICKY;
    }

    @Override
    public void onDestroy() {
        isRunning = false;
        if (handler != null) handler.removeCallbacks(heartbeatTask);
        try {
            if (wakeLock != null && wakeLock.isHeld()) wakeLock.release();
        } catch (Exception ignored) {}
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    private void createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel ch = new NotificationChannel(
                CHANNEL_ID,
                "SR YouPI Payment Observer",
                NotificationManager.IMPORTANCE_LOW
            );
            ch.setDescription("Keeps Shri Ram Clothings UPI payment detection active");
            ch.setShowBadge(false);
            NotificationManager nm = getSystemService(NotificationManager.class);
            if (nm != null) nm.createNotificationChannel(ch);
        }
    }

    private Notification buildNotification(String text) {
        Intent openIntent = new Intent(this, MainActivity.class);
        int piFlags = Build.VERSION.SDK_INT >= Build.VERSION_CODES.M
            ? PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT
            : PendingIntent.FLAG_UPDATE_CURRENT;
        PendingIntent pi = PendingIntent.getActivity(this, 0, openIntent, piFlags);

        return new Notification.Builder(this, CHANNEL_ID)
            .setContentTitle("SR YouPI Observer Active")
            .setContentText(text)
            .setSmallIcon(R.drawable.ic_stat_observer)
            .setContentIntent(pi)
            .setOngoing(true)
            .build();
    }
}

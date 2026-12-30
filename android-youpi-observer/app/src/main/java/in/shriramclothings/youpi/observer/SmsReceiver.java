package in.shriramclothings.youpi.observer;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.provider.Telephony;
import android.telephony.SmsMessage;
import android.util.Log;

import java.util.LinkedHashMap;
import java.util.Map;

/**
 * High-priority SMS receiver that concatenates multipart bank SMS PDUs
 * per sender so 12-digit UTRs are never truncated.
 */
public class SmsReceiver extends BroadcastReceiver {
    private static final String TAG = "SRSmsReceiver";

    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null || !Telephony.Sms.Intents.SMS_RECEIVED_ACTION.equals(intent.getAction())) return;
        SmsMessage[] messages = Telephony.Sms.Intents.getMessagesFromIntent(intent);
        if (messages == null || messages.length == 0) return;

        final ApiClient client = new ApiClient(context);
        if (!client.isPaired()) return;

        Map<String, StringBuilder> grouped = new LinkedHashMap<>();
        Map<String, Long> timestamps = new LinkedHashMap<>();
        for (SmsMessage sms : messages) {
            if (sms == null) continue;
            String sender = sms.getOriginatingAddress();
            String body = sms.getMessageBody();
            if (sender == null || body == null) continue;
            StringBuilder sb = grouped.get(sender);
            if (sb == null) {
                sb = new StringBuilder();
                grouped.put(sender, sb);
                timestamps.put(sender, sms.getTimestampMillis());
            }
            sb.append(body);
        }

        final PendingResult pending = goAsync();
        new Thread(() -> {
            try {
                for (Map.Entry<String, StringBuilder> entry : grouped.entrySet()) {
                    String sender = entry.getKey();
                    String fullBody = entry.getValue().toString();
                    BankSmsFilter.FilterDecision decision = BankSmsFilter.evaluate(sender, fullBody);
                    if (!decision.allowed) {
                        Log.d(TAG, "Dropped SMS [" + sender + "]: " + decision.reason);
                        continue;
                    }
                    long ts = timestamps.get(sender) != null ? timestamps.get(sender) : System.currentTimeMillis();
                    client.sendObservation("ANDROID_OBSERVER", sender, fullBody, ts);
                }
            } finally {
                pending.finish();
            }
        }).start();
    }
}

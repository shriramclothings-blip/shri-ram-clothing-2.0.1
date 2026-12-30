package in.shriramclothings.youpi.observer;

import android.util.Log;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Strict On-Device Bank Credit SMS Filter (Ported from YouPI-PG V2).
 * - Immediately drops personal phone numbers, OTPs, promotional messages, and debits.
 * - Accepts ONLY institutional Indian bank/UPI credit alerts with a valid amount.
 */
public class BankSmsFilter {
    private static final String TAG = "SRBankSmsFilter";

    private static final Pattern NUMERIC_PHONE_PATTERN = Pattern.compile("^\\+?[0-9]{7,15}$");
    private static final Pattern INSTITUTIONAL_SENDER_PATTERN = Pattern.compile("^(?:[A-Za-z]{2}-)?([A-Za-z0-9]{3,12})(?:-[A-Za-z])?$");
    private static final Pattern CREDIT_KEYWORD_PATTERN = Pattern.compile(
        "(?:credited|received|deposit(?:ed)?|payment\\s+received|money\\s+received|upi/cr|transferred\\s+to\\s+your|has\\s+transferred|deposited\\s+in|added\\s+to\\s+your)",
        Pattern.CASE_INSENSITIVE
    );
    private static final Pattern DEBIT_KEYWORD_PATTERN = Pattern.compile(
        "(?:\\bdebited\\b|\\bspent\\b|\\bwithdrawn\\b|\\bpaid\\s+rs|\\bsent\\s+rs|\\bpayment\\s+sent)",
        Pattern.CASE_INSENSITIVE
    );
    private static final Pattern AMOUNT_PATTERN = Pattern.compile(
        "(?:Rs\\.?|INR|₹)\\s*([0-9,]+(?:\\.[0-9]{1,2})?)",
        Pattern.CASE_INSENSITIVE
    );

    public static class FilterDecision {
        public final boolean allowed;
        public final String reason;

        public FilterDecision(boolean allowed, String reason) {
            this.allowed = allowed;
            this.reason = reason;
        }
    }

    public static FilterDecision evaluate(String sender, String body) {
        if (sender == null || sender.trim().isEmpty()) return new FilterDecision(false, "EMPTY_SENDER");
        if (body == null || body.trim().isEmpty()) return new FilterDecision(false, "EMPTY_BODY");

        String cleanSender = sender.trim().replaceAll("\\s+", "");
        if (NUMERIC_PHONE_PATTERN.matcher(cleanSender).matches()) {
            return new FilterDecision(false, "PERSONAL_NUMBER_DROPPED");
        }
        if (!INSTITUTIONAL_SENDER_PATTERN.matcher(cleanSender).matches()) {
            return new FilterDecision(false, "NON_INSTITUTIONAL_SENDER");
        }
        if (!CREDIT_KEYWORD_PATTERN.matcher(body).find()) {
            return new FilterDecision(false, "NO_CREDIT_KEYWORD");
        }

        Matcher dm = DEBIT_KEYWORD_PATTERN.matcher(body);
        Matcher cm = CREDIT_KEYWORD_PATTERN.matcher(body);
        if (dm.find() && cm.find() && dm.start() < cm.start()) {
            return new FilterDecision(false, "DEBIT_ALERT_DROPPED");
        }

        Matcher am = AMOUNT_PATTERN.matcher(body);
        if (!am.find()) {
            return new FilterDecision(false, "NO_AMOUNT");
        }

        Log.i(TAG, "Accepted bank credit SMS from " + cleanSender);
        return new FilterDecision(true, "ACCEPTED");
    }
}

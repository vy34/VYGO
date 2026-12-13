package vn.vygo.app;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;

import com.google.firebase.messaging.FirebaseMessagingService;
import com.google.firebase.messaging.RemoteMessage;

import java.util.regex.Pattern;

public final class NotificationMessagingService extends FirebaseMessagingService {
    static final String NOTICE_ID = "noticeId";
    static final String ORDER_ID = "orderId";
    private static final String CHANNEL = "orders";
    private static final Pattern ID_PATTERN = Pattern.compile("[0-9a-fA-F]{8}(?:-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}");

    static boolean isId(String value) {
        return value != null && ID_PATTERN.matcher(value).matches();
    }

    static boolean canNotify(Context context) {
        return (Build.VERSION.SDK_INT < 33
                || context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED)
                && context.getSystemService(NotificationManager.class).areNotificationsEnabled();
    }

    static void createChannel(Context context) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            context.getSystemService(NotificationManager.class).createNotificationChannel(
                    new NotificationChannel(CHANNEL, "Thông báo VYGO", NotificationManager.IMPORTANCE_HIGH));
        }
    }

    @Override
    public void onMessageReceived(RemoteMessage message) {
        String noticeId = message.getData().get(NOTICE_ID);
        String orderId = message.getData().get(ORDER_ID);
        String key = isId(noticeId) ? NOTICE_ID : ORDER_ID;
        String id = key.equals(NOTICE_ID) ? noticeId : orderId;
        RemoteMessage.Notification content = message.getNotification();
        if (!isId(id) || content == null || !canNotify(this)) return;
        createChannel(this);
        Intent open = new Intent(this, MainActivity.class).putExtra(key, id).addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP);
        open.setData(Uri.fromParts("vygo-notice", id, null));
        PendingIntent tap = PendingIntent.getActivity(this, id.hashCode(), open,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        Notification.Builder notification = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                ? new Notification.Builder(this, CHANNEL)
                : new Notification.Builder(this).setPriority(Notification.PRIORITY_HIGH).setDefaults(Notification.DEFAULT_ALL);
        getSystemService(NotificationManager.class).notify(id, 0, notification
                .setSmallIcon(R.drawable.ic_order_notification)
                .setContentTitle("VYGO")
                .setContentText(content.getBody())
                .setVisibility(Notification.VISIBILITY_PRIVATE)
                .setAutoCancel(true)
                .setContentIntent(tap)
                .build());
    }
}

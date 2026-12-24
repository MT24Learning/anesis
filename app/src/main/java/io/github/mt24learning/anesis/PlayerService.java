package io.github.mt24learning.anesis;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.graphics.drawable.Icon;
import android.media.AudioManager;
import android.media.MediaMetadata;
import android.media.session.MediaSession;
import android.media.session.PlaybackState;
import android.os.IBinder;
import android.os.PowerManager;

/**
 * Keeps the app playing with the screen off, and carries the lock screen, notification and
 * headphone buttons to the page, where the sound is made.
 */
public class PlayerService extends Service {
    private static PlayerService running;
    private static String title, artist;
    private static long duration, position;
    private static float rate; // 0 when paused

    private MediaSession session;
    private NotificationManager notifications;
    private PowerManager.WakeLock awake; // held while music plays, so that the phone does not fall asleep between two songs

    static void show(Context context, String title, String artist, long duration, long position, float rate) {
        PlayerService.title = title;
        PlayerService.artist = artist;
        PlayerService.duration = duration;
        PlayerService.position = position;
        PlayerService.rate = rate;
        if (running != null) {
            running.notifications.notify(1, running.update());
        } else if (rate > 0) {
            try {
                context.startForegroundService(new Intent(context, PlayerService.class));
            } catch (IllegalStateException fromTheBackground) {
                // Android 12 and newer: the music plays without a notification until the app is opened again
            }
        }
    }

    private final BroadcastReceiver headphonesUnplugged = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            MainActivity.run("player.pause()");
        }
    };

    @Override
    public void onCreate() {
        running = this;
        notifications = getSystemService(NotificationManager.class);
        notifications.createNotificationChannel(
                new NotificationChannel("player", "Playback", NotificationManager.IMPORTANCE_LOW));
        awake = getSystemService(PowerManager.class).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "Anesis:music");
        awake.setReferenceCounted(false);
        session = new MediaSession(this, "Anesis");
        session.setCallback(new MediaSession.Callback() {
            @Override public void onPlay() { MainActivity.run("player.play()"); }
            @Override public void onPause() { MainActivity.run("player.pause()"); }
            @Override public void onStop() { MainActivity.run("player.pause()"); }
            @Override public void onSkipToNext() { MainActivity.run("player.next()"); }
            @Override public void onSkipToPrevious() { MainActivity.run("player.previous()"); }
            @Override public void onSeekTo(long ms) { MainActivity.run("player.seek(" + ms / 1000.0 + ")"); }
        });
        session.setActive(true);
        registerReceiver(headphonesUnplugged, new IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY));
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        startForeground(1, update());
        if (intent.getAction() != null) MainActivity.run(intent.getAction()); // a notification button
        return START_NOT_STICKY;
    }

    private Notification update() {
        if (rate > 0) awake.acquire();
        else awake.release();
        session.setMetadata(new MediaMetadata.Builder()
                .putString(MediaMetadata.METADATA_KEY_TITLE, title)
                .putString(MediaMetadata.METADATA_KEY_ARTIST, artist)
                .putLong(MediaMetadata.METADATA_KEY_DURATION, duration)
                .build());
        session.setPlaybackState(new PlaybackState.Builder()
                .setActions(PlaybackState.ACTION_PLAY | PlaybackState.ACTION_PAUSE | PlaybackState.ACTION_PLAY_PAUSE
                        | PlaybackState.ACTION_SKIP_TO_NEXT | PlaybackState.ACTION_SKIP_TO_PREVIOUS
                        | PlaybackState.ACTION_SEEK_TO)
                .setState(rate > 0 ? PlaybackState.STATE_PLAYING : PlaybackState.STATE_PAUSED, position, rate)
                .build());
        PendingIntent open = PendingIntent.getActivity(this, 0,
                new Intent(this, MainActivity.class), PendingIntent.FLAG_IMMUTABLE);
        return new Notification.Builder(this, "player")
                .setSmallIcon(R.drawable.ic_notification)
                .setContentTitle(title)
                .setContentText(artist)
                .setContentIntent(open)
                .setOngoing(rate > 0)
                .setVisibility(Notification.VISIBILITY_PUBLIC)
                .addAction(button(android.R.drawable.ic_media_previous, "Previous", "player.previous()"))
                .addAction(rate > 0
                        ? button(android.R.drawable.ic_media_pause, "Pause", "player.pause()")
                        : button(android.R.drawable.ic_media_play, "Play", "player.play()"))
                .addAction(button(android.R.drawable.ic_media_next, "Next", "player.next()"))
                .setStyle(new Notification.MediaStyle()
                        .setMediaSession(session.getSessionToken())
                        .setShowActionsInCompactView(0, 1, 2))
                .build();
    }

    private Notification.Action button(int icon, String label, String command) {
        PendingIntent tap = PendingIntent.getService(this, 0,
                new Intent(this, PlayerService.class).setAction(command), PendingIntent.FLAG_IMMUTABLE);
        return new Notification.Action.Builder(Icon.createWithResource(this, icon), label, tap).build();
    }

    /** The app was swiped away from the recent apps. */
    @Override
    public void onTaskRemoved(Intent intent) {
        stopSelf();
    }

    @Override
    public void onDestroy() {
        running = null;
        awake.release();
        unregisterReceiver(headphonesUnplugged);
        session.release();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}

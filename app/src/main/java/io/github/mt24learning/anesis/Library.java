package io.github.mt24learning.anesis;

import android.Manifest;
import android.content.ContentUris;
import android.content.Context;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.provider.MediaStore;
import java.io.IOException;
import java.io.InputStream;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** The music on the phone, whichever app saved it. Songs are only ever read. */
final class Library {
    static final Uri PHONE = MediaStore.Audio.Media.EXTERNAL_CONTENT_URI;
    static final String PERMISSION = Build.VERSION.SDK_INT >= 33
            ? Manifest.permission.READ_MEDIA_AUDIO : Manifest.permission.READ_EXTERNAL_STORAGE;

    private final Context context;

    Library(Context context) {
        this.context = context;
    }

    boolean mayRead() {
        return context.checkSelfPermission(PERMISSION) == PackageManager.PERMISSION_GRANTED;
    }

    /** JSON array of {id, title, artist, duration in ms}, newest first. */
    String list() throws JSONException {
        JSONArray songs = new JSONArray();
        if (!mayRead()) return songs.toString();
        String[] columns = {MediaStore.Audio.Media._ID, MediaStore.Audio.Media.TITLE,
                MediaStore.Audio.Media.ARTIST, MediaStore.Audio.Media.DURATION};
        // Leaves out notification sounds and the voice messages of chat apps.
        String music = MediaStore.Audio.Media.IS_MUSIC + " != 0"
                + " AND " + MediaStore.Audio.Media.DURATION + " >= 30000"
                + " AND " + MediaStore.Audio.Media.DATA + " NOT LIKE '%/Android/media/%'"
                + " AND " + MediaStore.Audio.Media.DATA + " NOT LIKE '%/WhatsApp/%'";
        try (Cursor row = context.getContentResolver().query(PHONE, columns, music, null,
                MediaStore.Audio.Media.DATE_ADDED + " DESC")) {
            while (row != null && row.moveToNext()) {
                String artist = row.getString(2);
                songs.put(new JSONObject()
                        .put("id", String.valueOf(row.getLong(0)))
                        .put("title", tidy(row.getString(1)))
                        .put("artist", artist == null || artist.equals(MediaStore.UNKNOWN_STRING) ? "" : artist)
                        .put("duration", row.getLong(3)));
            }
        }
        return songs.toString();
    }

    InputStream open(String id) throws IOException {
        return context.getContentResolver().openInputStream(ContentUris.withAppendedId(PHONE, Long.parseLong(id)));
    }

    /** "My_song(MP3_160K)", as downloaders name their files, becomes "My song". */
    private static String tidy(String title) {
        if (title == null) return "";
        String tidy = title.replace('_', ' ').replaceFirst("(?i)\\s*\\(?\\b(mp3|m4a) \\d+k\\b\\)?\\s*$", "").trim();
        return tidy.isEmpty() ? title : tidy;
    }
}

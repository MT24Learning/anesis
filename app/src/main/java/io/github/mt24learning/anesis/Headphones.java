package io.github.mt24learning.anesis;

import android.content.Context;
import android.media.AudioAttributes;
import android.media.AudioDeviceCallback;
import android.media.AudioDeviceInfo;
import android.media.AudioManager;
import android.media.MediaRouter;
import android.os.Build;
import java.util.List;
import org.json.JSONException;
import org.json.JSONObject;

/** Tells the page where the sound comes out, so each pair of headphones gets its own calibration. */
final class Headphones extends AudioDeviceCallback {
    // The order in which Android 12 and older choose where music goes.
    private static final int[] TYPES = {AudioDeviceInfo.TYPE_HEARING_AID, AudioDeviceInfo.TYPE_BLE_HEADSET,
            AudioDeviceInfo.TYPE_BLUETOOTH_A2DP, AudioDeviceInfo.TYPE_WIRED_HEADPHONES,
            AudioDeviceInfo.TYPE_WIRED_HEADSET, AudioDeviceInfo.TYPE_USB_HEADSET, AudioDeviceInfo.TYPE_USB_DEVICE};

    private final AudioManager audio;
    private final MediaRouter routes;

    Headphones(Context context) {
        audio = context.getSystemService(AudioManager.class);
        routes = context.getSystemService(MediaRouter.class);
        audio.registerAudioDeviceCallback(this, null);
    }

    void forget() {
        audio.unregisterAudioDeviceCallback(this);
    }

    @Override
    public void onAudioDevicesAdded(AudioDeviceInfo[] devices) {
        MainActivity.run("headphones.changed()");
    }

    @Override
    public void onAudioDevicesRemoved(AudioDeviceInfo[] devices) {
        MainActivity.run("headphones.changed()");
    }

    /** {name, headphones: false for the phone's own speaker}. */
    String output() throws JSONException {
        AudioDeviceInfo device = connected();
        return new JSONObject()
                .put("name", device == null ? "Phone speaker" : nameOf(device))
                .put("headphones", device != null)
                .toString();
    }

    private AudioDeviceInfo connected() {
        if (Build.VERSION.SDK_INT >= 33) {
            List<AudioDeviceInfo> playing = audio.getAudioDevicesForAttributes(new AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_MEDIA)
                    .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
                    .build());
            return choose(playing.toArray(new AudioDeviceInfo[0]));
        }
        return choose(audio.getDevices(AudioManager.GET_DEVICES_OUTPUTS));
    }

    /** A pair that is plugged in while another is connected by Bluetooth takes the sound over; the route says which of them has it. */
    private boolean overBluetooth() {
        MediaRouter.RouteInfo route = routes.getSelectedRoute(MediaRouter.ROUTE_TYPE_LIVE_AUDIO);
        return route == null || route.getDeviceType() == MediaRouter.RouteInfo.DEVICE_TYPE_BLUETOOTH;
    }

    private AudioDeviceInfo choose(AudioDeviceInfo[] devices) {
        boolean plugged = false, bluetooth = false;
        for (AudioDeviceInfo device : devices) {
            int type = device.getType();
            bluetooth |= type == AudioDeviceInfo.TYPE_BLUETOOTH_A2DP;
            plugged |= type == AudioDeviceInfo.TYPE_WIRED_HEADPHONES || type == AudioDeviceInfo.TYPE_WIRED_HEADSET || type == AudioDeviceInfo.TYPE_USB_HEADSET;
        }
        boolean skipBluetooth = plugged && bluetooth && !overBluetooth();
        for (int type : TYPES) {
            if (skipBluetooth && type == AudioDeviceInfo.TYPE_BLUETOOTH_A2DP) continue;
            for (AudioDeviceInfo device : devices) {
                if (device.getType() == type) return device;
            }
        }
        return null;
    }

    /** A wired pair has no name of its own; Android answers with the name of the phone. */
    private static String nameOf(AudioDeviceInfo device) {
        int type = device.getType();
        if (type == AudioDeviceInfo.TYPE_WIRED_HEADPHONES || type == AudioDeviceInfo.TYPE_WIRED_HEADSET) {
            return "Wired headphones";
        }
        String name = device.getProductName().toString().trim();
        if (!name.isEmpty() && !name.equals(Build.MODEL)) return name;
        return type == AudioDeviceInfo.TYPE_USB_HEADSET || type == AudioDeviceInfo.TYPE_USB_DEVICE
                ? "USB headphones" : "Bluetooth headphones";
    }
}

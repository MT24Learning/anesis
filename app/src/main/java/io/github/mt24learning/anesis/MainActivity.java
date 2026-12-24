package io.github.mt24learning.anesis;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.database.ContentObserver;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.view.View;
import android.view.WindowInsets;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.window.OnBackInvokedCallback;
import android.window.OnBackInvokedDispatcher;
import java.io.IOException;
import org.json.JSONException;

/** Shows the page in assets/ and gives it what only the phone can do: songs, headphones, playing on. */
public class MainActivity extends Activity {
    // Android reserves this name for pages that live inside an app; it is never fetched from the internet.
    private static final String HOST = "appassets.androidplatform.net";
    private static final int ALLOW = 1;

    private static MainActivity current;
    private WebView web;
    private Library library;
    private Headphones headphones;
    private boolean watching;
    private boolean refusedBefore, askedBefore;

    /** Another app added, changed or removed music. */
    private final ContentObserver phoneMusic = new ContentObserver(new Handler(Looper.getMainLooper())) {
        @Override
        public void onChange(boolean self) {
            run("library.changed()");
        }
    };

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        current = this;
        library = new Library(this);
        headphones = new Headphones(this);

        web = new WebView(this);
        web.setBackgroundColor(getColor(R.color.ink));
        web.getSettings().setJavaScriptEnabled(true);
        web.getSettings().setDomStorageEnabled(true);
        web.getSettings().setMediaPlaybackRequiresUserGesture(false); // lock screen buttons are not page taps
        web.setWebViewClient(new LocalPages());
        web.addJavascriptInterface(new Bridge(), "Native");

        FrameLayout frame = new FrameLayout(this);
        frame.addView(web);
        setContentView(frame);
        if (Build.VERSION.SDK_INT >= 30) keepClearOfSystemBars(frame);
        if (Build.VERSION.SDK_INT >= 33) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                    OnBackInvokedDispatcher.PRIORITY_DEFAULT, new OnBackInvokedCallback() {
                        @Override
                        public void onBackInvoked() {
                            goBack();
                        }
                    });
        }
        web.loadUrl("https://" + HOST + "/index.html");
    }

    /** Back from another app, or from answering the permission question. */
    @Override
    protected void onResume() {
        super.onResume();
        if (!watching && library.mayRead()) {
            getContentResolver().registerContentObserver(Library.PHONE, true, phoneMusic);
            watching = true;
        }
        run("library.changed()");
    }

    @Override
    public void onRequestPermissionsResult(int request, String[] permissions, int[] answers) {
        // Refused for good earlier: Android no longer shows the question, only its settings can change that.
        if (permissions.length > 0 && !library.mayRead() && askedBefore && !refusedBefore && !shouldShowRequestPermissionRationale(Library.PERMISSION)) {
            startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                    Uri.fromParts("package", getPackageName(), null)));
        }
    }

    private static void keepClearOfSystemBars(View frame) {
        frame.setOnApplyWindowInsetsListener(new View.OnApplyWindowInsetsListener() {
            @Override
            public WindowInsets onApplyWindowInsets(View view, WindowInsets insets) {
                Insets edge = insets.getInsets(WindowInsets.Type.systemBars()
                        | WindowInsets.Type.displayCutout());
                view.setPadding(edge.left, edge.top, edge.right, edge.bottom);
                return WindowInsets.CONSUMED;
            }
        });
    }

    /** Runs a command in the page, from any thread. */
    static void run(final String script) {
        final MainActivity activity = current;
        if (activity == null) return;
        activity.runOnUiThread(new Runnable() {
            @Override
            public void run() {
                activity.web.evaluateJavascript(script, null);
            }
        });
    }

    /** Android 15 and older; newer versions use the callback registered above. */
    @Override
    public void onBackPressed() {
        goBack();
    }

    /** Closes an open sheet; otherwise leaves the app without stopping the music. */
    private void goBack() {
        web.evaluateJavascript("goBack()", new ValueCallback<String>() {
            @Override
            public void onReceiveValue(String closedSomething) {
                if (!"true".equals(closedSomething)) moveTaskToBack(true);
            }
        });
    }

    @Override
    protected void onDestroy() {
        if (current == this) current = null;
        getContentResolver().unregisterContentObserver(phoneMusic);
        headphones.forget();
        stopService(new Intent(this, PlayerService.class));
        web.destroy();
        super.onDestroy();
    }

    // ---------- What the page can ask for (window.Native) ----------

    private final class Bridge {
        @JavascriptInterface
        public String list() throws JSONException {
            return library.list();
        }

        @JavascriptInterface
        public String output() throws JSONException {
            return headphones.output();
        }

        @JavascriptInterface
        public boolean allowed() {
            return library.mayRead();
        }

        @JavascriptInterface
        public void allow() {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    askedBefore = getPreferences(MODE_PRIVATE).getBoolean("asked", false); // the first question never leads to the settings
                    getPreferences(MODE_PRIVATE).edit().putBoolean("asked", true).apply();
                    refusedBefore = shouldShowRequestPermissionRationale(Library.PERMISSION);
                    requestPermissions(new String[] {Library.PERMISSION}, ALLOW);
                }
            });
        }

        @JavascriptInterface
        public void state(final String title, final String artist, final double duration, final double position, final double rate) {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    PlayerService.show(MainActivity.this, title, artist, (long) duration, (long) position, (float) rate);
                }
            });
        }
    }

    // ---------- Serving the page and the songs from inside the app ----------

    private final class LocalPages extends WebViewClient {
        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            Uri address = request.getUrl();
            String path = address.getPath();
            try {
                if (!HOST.equals(address.getHost()) || path == null) throw new IOException();
                if (path.startsWith("/song/")) {
                    return new WebResourceResponse("application/octet-stream", null, library.open(path.substring(6)));
                }
                return new WebResourceResponse(typeOf(path), "utf-8", getAssets().open(path.substring(1)));
            } catch (IOException | IllegalArgumentException | SecurityException missing) {
                return new WebResourceResponse("text/plain", null, 404, "Not found", null, null);
            }
        }

        private String typeOf(String path) {
            if (path.endsWith(".html")) return "text/html";
            if (path.endsWith(".js")) return "text/javascript";
            if (path.endsWith(".css")) return "text/css";
            if (path.endsWith(".webp")) return "image/webp";
            return "font/woff2";
        }

        /** The page never leaves the app. Its one link, to the site of its maker, opens in the browser; nothing else can. */
        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            if (!"https://mt24elenkosmos.github.io/".equals(request.getUrl().toString())) return true;
            try {
                startActivity(new Intent(Intent.ACTION_VIEW, request.getUrl()));
            } catch (ActivityNotFoundException noBrowser) {
                // then the link leads nowhere
            }
            return true;
        }

        /** The phone ran out of memory and closed the page: open it again instead of crashing. */
        @Override
        public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
            recreate();
            return true;
        }
    }
}

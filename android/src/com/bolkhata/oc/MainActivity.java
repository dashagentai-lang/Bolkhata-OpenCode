package com.bolkhata.oc;

import android.Manifest;
import android.annotation.TargetApi;
import android.app.Activity;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.res.AssetManager;
import android.graphics.Color;
import android.graphics.drawable.ColorDrawable;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import android.view.View;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.Locale;
import java.util.concurrent.atomic.AtomicBoolean;

public class MainActivity extends Activity {
    private static final int REQ_AUDIO = 4101;
    private static final int REQ_FILE = 4102;
    private static final int BG_COLOR = 0xFFF5F6FB;
    private static final String ASSET_ROOT = "www";

    private WebView webView;
    private LoopbackServer server;
    private ValueCallback<Uri[]> fileChooserCallback;
    private PermissionRequest pendingPermissionRequest;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        Window window = getWindow();
        window.getDecorView().setBackgroundColor(BG_COLOR);
        window.setBackgroundDrawable(new ColorDrawable(BG_COLOR));
        if (Build.VERSION.SDK_INT >= 30) configureEdgeToEdge30(window);
        else configureEdgeToEdgeLegacy(window);

        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(BG_COLOR);

        webView = new WebView(this);
        configureWebView(webView);
        applyInsets(webView);
        root.addView(webView, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT));

        setContentView(root);

        try {
            server = new LoopbackServer(getAssets());
            server.start();
            webView.loadUrl("http://127.0.0.1:" + server.getPort() + "/");
        } catch (IOException error) {
            Toast.makeText(this, "Could not start local server: " + error.getMessage(), Toast.LENGTH_LONG).show();
        }
    }

    private void configureWebView(WebView view) {
        WebSettings settings = view.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setSupportZoom(false);
        settings.setBuiltInZoomControls(false);
        settings.setDisplayZoomControls(false);
        settings.setTextZoom(100);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE);
        settings.setJavaScriptCanOpenWindowsAutomatically(false);
        settings.setAllowFileAccessFromFileURLs(false);
        settings.setAllowUniversalAccessFromFileURLs(false);

        view.setBackgroundColor(BG_COLOR);
        view.setWebContentsDebuggingEnabled(false);
        view.addJavascriptInterface(new Bridge(), "AndroidBridge");

        view.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView webView, WebResourceRequest request) {
                return handleNavigation(request.getUrl());
            }

            @Override
            @SuppressWarnings("deprecation")
            public boolean shouldOverrideUrlLoading(WebView webView, String url) {
                return handleNavigation(Uri.parse(url));
            }
        });

        view.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onPermissionRequest(PermissionRequest request) {
                handlePermissionRequest(request);
            }

            @Override
            public boolean onShowFileChooser(WebView webView, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (fileChooserCallback != null) {
                    try {
                        fileChooserCallback.onReceiveValue(null);
                    } catch (Exception ignored) {
                        /* previous callback already gone */
                    }
                    fileChooserCallback = null;
                }
                fileChooserCallback = callback;
                Intent intent = new Intent(Intent.ACTION_GET_CONTENT);
                intent.addCategory(Intent.CATEGORY_OPENABLE);
                intent.setType("image/*");
                try {
                    startActivityForResult(Intent.createChooser(intent, "Choose ledger photo"), REQ_FILE);
                    return true;
                } catch (Exception error) {
                    fileChooserCallback = null;
                    callback.onReceiveValue(null);
                    return false;
                }
            }
        });
    }

    private void handlePermissionRequest(final PermissionRequest request) {
        String[] resources = request.getResources();
        boolean wantsAudio = false;
        if (resources != null) {
            for (String resource : resources) {
                if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(resource)) {
                    wantsAudio = true;
                    break;
                }
            }
        }
        if (!wantsAudio) {
            request.deny();
            return;
        }
        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
            request.grant(new String[]{PermissionRequest.RESOURCE_AUDIO_CAPTURE});
            return;
        }
        if (pendingPermissionRequest != null) {
            try {
                pendingPermissionRequest.deny();
            } catch (Exception ignored) {
                /* superseded */
            }
        }
        pendingPermissionRequest = request;
        try {
            requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, REQ_AUDIO);
        } catch (Exception error) {
            pendingPermissionRequest = null;
            request.deny();
        }
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode != REQ_AUDIO) return;
        PermissionRequest pending = pendingPermissionRequest;
        pendingPermissionRequest = null;
        if (pending == null) return;
        if (grantResults != null && grantResults.length > 0
                && grantResults[0] == PackageManager.PERMISSION_GRANTED) {
            pending.grant(new String[]{PermissionRequest.RESOURCE_AUDIO_CAPTURE});
        } else {
            pending.deny();
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode != REQ_FILE) return;
        ValueCallback<Uri[]> callback = fileChooserCallback;
        fileChooserCallback = null;
        if (callback == null) return;
        Uri[] result = null;
        if (resultCode == RESULT_OK && data != null) {
            Uri uri = data.getData();
            if (uri != null) {
                result = new Uri[]{uri};
            } else if (data.getClipData() != null && data.getClipData().getItemCount() > 0) {
                result = new Uri[]{data.getClipData().getItemAt(0).getUri()};
            }
        }
        callback.onReceiveValue(result);
    }

    private boolean handleNavigation(Uri uri) {
        if (uri == null) return false;
        String scheme = uri.getScheme();
        if (scheme == null) scheme = "";
        String host = uri.getHost();
        boolean isHttp = "http".equalsIgnoreCase(scheme) || "https".equalsIgnoreCase(scheme);
        if (isHttp && ("127.0.0.1".equals(host) || "localhost".equals(host))) {
            return false;
        }
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, uri));
        } catch (Exception ignored) {
            /* no handler for this link */
        }
        return true;
    }

    @TargetApi(30)
    private void configureEdgeToEdge30(Window window) {
        window.setDecorFitsSystemWindows(false);
        window.setStatusBarColor(Color.TRANSPARENT);
        window.setNavigationBarColor(Color.TRANSPARENT);
        WindowInsetsController controller = window.getInsetsController();
        if (controller != null) {
            int light = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS
                    | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
            controller.setSystemBarsAppearance(light, light);
        }
    }

    @SuppressWarnings("deprecation")
    private void configureEdgeToEdgeLegacy(Window window) {
        window.setStatusBarColor(BG_COLOR);
        window.setNavigationBarColor(BG_COLOR);
        View decor = window.getDecorView();
        int flags = decor.getSystemUiVisibility()
                | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION;
        if (Build.VERSION.SDK_INT >= 23) flags |= View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
        if (Build.VERSION.SDK_INT >= 26) flags |= View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
        decor.setSystemUiVisibility(flags);
    }

    private void applyInsets(final View view) {
        if (Build.VERSION.SDK_INT >= 30) applyInsets30(view);
        else applyInsetsLegacy(view);
        view.requestApplyInsets();
    }

    @TargetApi(30)
    private void applyInsets30(final View view) {
        view.setOnApplyWindowInsetsListener(new View.OnApplyWindowInsetsListener() {
            @Override
            public WindowInsets onApplyWindowInsets(View target, WindowInsets insets) {
                android.graphics.Insets bars = insets.getInsets(
                        WindowInsets.Type.systemBars()
                                | WindowInsets.Type.displayCutout()
                                | WindowInsets.Type.ime());
                target.setPadding(bars.left, bars.top, bars.right, bars.bottom);
                return WindowInsets.CONSUMED;
            }
        });
    }

    @SuppressWarnings("deprecation")
    private void applyInsetsLegacy(final View view) {
        view.setOnApplyWindowInsetsListener(new View.OnApplyWindowInsetsListener() {
            @Override
            public WindowInsets onApplyWindowInsets(View target, WindowInsets insets) {
                target.setPadding(
                        insets.getSystemWindowInsetLeft(),
                        insets.getSystemWindowInsetTop(),
                        insets.getSystemWindowInsetRight(),
                        insets.getSystemWindowInsetBottom());
                return insets.consumeSystemWindowInsets();
            }
        });
    }

    @Override
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
        } else {
            super.onBackPressed();
        }
    }

    @Override
    protected void onDestroy() {
        if (server != null) {
            server.stop();
            server = null;
        }
        if (fileChooserCallback != null) {
            try {
                fileChooserCallback.onReceiveValue(null);
            } catch (Exception ignored) {
                /* ignore */
            }
            fileChooserCallback = null;
        }
        if (pendingPermissionRequest != null) {
            try {
                pendingPermissionRequest.deny();
            } catch (Exception ignored) {
                /* ignore */
            }
            pendingPermissionRequest = null;
        }
        if (webView != null) {
            webView.removeJavascriptInterface("AndroidBridge");
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }

    private static String sanitizeFilename(String raw) {
        String name = raw == null ? "" : raw.trim();
        int slash = Math.max(name.lastIndexOf('/'), name.lastIndexOf('\\'));
        if (slash >= 0) name = name.substring(slash + 1);
        name = name.replaceAll("[^A-Za-z0-9._-]", "_");
        while (name.startsWith(".")) name = name.substring(1);
        if (name.isEmpty()) name = "bol-khata-download.txt";
        if (name.length() > 120) name = name.substring(0, 120);
        return name;
    }

    private class Bridge {
        @JavascriptInterface
        public void saveText(String name, String mime, String base64) {
            final String safeName = sanitizeFilename(name);
            String safeMime = mime == null ? "" : mime.trim();
            if (safeMime.isEmpty()) safeMime = "application/octet-stream";
            try {
                byte[] bytes = Base64.decode(base64 == null ? "" : base64, Base64.DEFAULT);
                if (Build.VERSION.SDK_INT >= 29) saveToMediaStore(safeName, safeMime, bytes);
                else saveToAppDownloads(safeName, bytes);
                runOnUiThread(new Runnable() {
                    @Override
                    public void run() {
                        Toast.makeText(MainActivity.this, "Saved: " + safeName, Toast.LENGTH_LONG).show();
                    }
                });
            } catch (Exception error) {
                final String message = error.getMessage() == null ? "unknown error" : error.getMessage();
                runOnUiThread(new Runnable() {
                    @Override
                    public void run() {
                        Toast.makeText(MainActivity.this, "Save failed: " + message, Toast.LENGTH_LONG).show();
                    }
                });
            }
        }
    }

    @TargetApi(29)
    private void saveToMediaStore(String name, String mime, byte[] bytes) throws IOException {
        ContentResolver resolver = getContentResolver();
        ContentValues values = new ContentValues();
        values.put(MediaStore.MediaColumns.DISPLAY_NAME, name);
        values.put(MediaStore.MediaColumns.MIME_TYPE, mime);
        values.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
        values.put(MediaStore.MediaColumns.IS_PENDING, 1);
        Uri item = null;
        try {
            item = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
            if (item == null) throw new IOException("could not create download entry");
            OutputStream out = resolver.openOutputStream(item);
            if (out == null) throw new IOException("could not open download output");
            try {
                out.write(bytes);
                out.flush();
            } finally {
                try {
                    out.close();
                } catch (IOException ignored) {
                    /* ignore */
                }
            }
            ContentValues done = new ContentValues();
            done.put(MediaStore.MediaColumns.IS_PENDING, 0);
            resolver.update(item, done, null, null);
        } catch (Exception error) {
            if (item != null) {
                try {
                    resolver.delete(item, null, null);
                } catch (Exception ignored) {
                    /* ignore cleanup failure */
                }
            }
            if (error instanceof IOException) throw (IOException) error;
            throw new IOException(error.getMessage() == null ? "media store failed" : error.getMessage());
        }
    }

    private void saveToAppDownloads(String name, byte[] bytes) throws IOException {
        File dir = getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
        if (dir == null) dir = getFilesDir();
        if (dir == null) throw new IOException("downloads folder unavailable");
        if (!dir.exists() && !dir.mkdirs()) throw new IOException("could not create downloads folder");
        File target = new File(dir, name);
        FileOutputStream out = new FileOutputStream(target);
        try {
            out.write(bytes);
            out.flush();
        } finally {
            try {
                out.close();
            } catch (IOException ignored) {
                /* ignore */
            }
        }
    }

    private static final class LoopbackServer {
        private final AssetManager assets;
        private ServerSocket serverSocket;
        private Thread acceptThread;
        private final AtomicBoolean running = new AtomicBoolean(false);

        LoopbackServer(AssetManager assets) {
            this.assets = assets;
        }

        void start() throws IOException {
            serverSocket = new ServerSocket(0, 16, InetAddress.getByName("127.0.0.1"));
            running.set(true);
            acceptThread = new Thread(new Runnable() {
                @Override
                public void run() {
                    acceptLoop();
                }
            }, "bolkhata-http");
            acceptThread.setDaemon(true);
            acceptThread.start();
        }

        int getPort() {
            return serverSocket == null ? 0 : serverSocket.getLocalPort();
        }

        void stop() {
            running.set(false);
            if (serverSocket != null) {
                try {
                    serverSocket.close();
                } catch (IOException ignored) {
                    /* already closed */
                }
                serverSocket = null;
            }
            if (acceptThread != null) {
                try {
                    acceptThread.join(1000);
                } catch (InterruptedException ignored) {
                    Thread.currentThread().interrupt();
                }
                acceptThread = null;
            }
        }

        private void acceptLoop() {
            while (running.get()) {
                try {
                    final Socket socket = serverSocket.accept();
                    Thread handler = new Thread(new Runnable() {
                        @Override
                        public void run() {
                            handle(socket);
                        }
                    }, "bolkhata-http-conn");
                    handler.setDaemon(true);
                    handler.start();
                } catch (IOException error) {
                    if (!running.get()) break;
                } catch (NullPointerException error) {
                    break;
                }
            }
        }

        private void handle(Socket socket) {
            try {
                socket.setSoTimeout(5000);
                InputStream in = socket.getInputStream();
                ByteArrayOutputStream headerBytes = new ByteArrayOutputStream();
                int p3 = -1, p2 = -1, p1 = -1, b;
                while ((b = in.read()) != -1) {
                    headerBytes.write(b);
                    if (headerBytes.size() > 16384) break;
                    if (p3 == '\r' && p2 == '\n' && p1 == '\r' && b == '\n') break;
                    p3 = p2;
                    p2 = p1;
                    p1 = b;
                }
                String head = new String(headerBytes.toByteArray(), StandardCharsets.ISO_8859_1);
                String firstLine = head.split("\r\n", 2)[0];
                String[] parts = firstLine.split(" ");
                if (parts.length < 2) {
                    sendText(socket, 400, "Bad Request");
                    return;
                }
                String method = parts[0];
                String target = parts[1];
                if (!"GET".equals(method) && !"HEAD".equals(method)) {
                    sendText(socket, 405, "Method Not Allowed");
                    return;
                }
                int query = target.indexOf('?');
                if (query >= 0) target = target.substring(0, query);
                String path;
                try {
                    path = URLDecoder.decode(target, "UTF-8");
                } catch (Exception error) {
                    sendText(socket, 400, "Bad Request");
                    return;
                }
                if (!path.startsWith("/")) path = "/" + path;
                if (path.indexOf('\0') >= 0 || path.contains("..") || path.contains("\\")) {
                    sendText(socket, 403, "Forbidden");
                    return;
                }
                if ("/".equals(path)) path = "/index.html";
                byte[] body;
                try {
                    body = readAsset(ASSET_ROOT + path);
                } catch (IOException error) {
                    sendText(socket, 404, "Not Found");
                    return;
                }
                writeResponse(socket, 200, "OK", mimeFor(path), body, "HEAD".equals(method));
            } catch (Exception ignored) {
                /* connection dropped */
            } finally {
                try {
                    socket.close();
                } catch (IOException ignored) {
                    /* ignore */
                }
            }
        }

        private byte[] readAsset(String assetPath) throws IOException {
            InputStream stream = assets.open(assetPath);
            try {
                ByteArrayOutputStream out = new ByteArrayOutputStream();
                byte[] buffer = new byte[8192];
                int count;
                while ((count = stream.read(buffer)) != -1) {
                    out.write(buffer, 0, count);
                }
                return out.toByteArray();
            } finally {
                try {
                    stream.close();
                } catch (IOException ignored) {
                    /* ignore */
                }
            }
        }

        private static String mimeFor(String path) {
            int dot = path.lastIndexOf('.');
            String ext = dot >= 0 ? path.substring(dot + 1).toLowerCase(Locale.US) : "";
            switch (ext) {
                case "html":
                case "htm":
                    return "text/html; charset=utf-8";
                case "js":
                case "mjs":
                    return "text/javascript; charset=utf-8";
                case "css":
                    return "text/css; charset=utf-8";
                case "json":
                    return "application/json; charset=utf-8";
                case "webmanifest":
                    return "application/manifest+json; charset=utf-8";
                case "svg":
                    return "image/svg+xml";
                case "png":
                    return "image/png";
                case "jpg":
                case "jpeg":
                    return "image/jpeg";
                case "ico":
                    return "image/x-icon";
                case "txt":
                    return "text/plain; charset=utf-8";
                default:
                    return "application/octet-stream";
            }
        }

        private static void sendText(Socket socket, int status, String message) throws IOException {
            byte[] body = (message + "\n").getBytes(StandardCharsets.UTF_8);
            writeResponse(socket, status, message, "text/plain; charset=utf-8", body, false);
        }

        private static void writeResponse(Socket socket, int status, String reason, String contentType,
                                           byte[] body, boolean headOnly) throws IOException {
            OutputStream out = socket.getOutputStream();
            String headers = "HTTP/1.1 " + status + " " + reason + "\r\n"
                    + "Content-Type: " + contentType + "\r\n"
                    + "Content-Length: " + body.length + "\r\n"
                    + "Cache-Control: no-cache\r\n"
                    + "X-Content-Type-Options: nosniff\r\n"
                    + "Connection: close\r\n\r\n";
            out.write(headers.getBytes(StandardCharsets.ISO_8859_1));
            if (!headOnly) out.write(body);
            out.flush();
        }
    }
}

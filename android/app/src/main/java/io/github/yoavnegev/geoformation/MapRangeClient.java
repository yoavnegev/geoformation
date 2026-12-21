package io.github.yoavnegev.geoformation;

import android.content.res.AssetFileDescriptor;
import android.util.Log;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import com.getcapacitor.Bridge;
import com.getcapacitor.BridgeWebViewClient;
import java.io.FileInputStream;
import java.io.FilterInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.HashMap;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Serves byte ranges of the bundled offline map (data/israel.pmtiles). The map reader asks for small ranges at
 * random offsets; Capacitor's own file server sends the right headers but always starts at byte 0.
 * The file is stored uncompressed in the APK (build.gradle noCompress), so a range is a seek, not an inflate.
 */
class MapRangeClient extends BridgeWebViewClient {
    private static final String TAG = "Geoformation";
    private static final String ASSET = "public/data/israel.pmtiles";
    private static final Pattern RANGE = Pattern.compile("bytes=(\\d+)-(\\d*)");
    private final Bridge bridge;

    MapRangeClient(Bridge bridge) {
        super(bridge);
        this.bridge = bridge;
    }

    @Override
    public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
        String path = request.getUrl().getPath();
        if (path == null || !path.endsWith("/data/israel.pmtiles")) return super.shouldInterceptRequest(view, request);
        String range = header(request, "Range");
        try {
            AssetFileDescriptor fd = bridge.getContext().getAssets().openFd(ASSET);
            long total = fd.getLength();
            long from = 0, to = total - 1;
            Matcher m = range == null ? null : RANGE.matcher(range);
            if (m != null && m.matches()) {
                from = Long.parseLong(m.group(1));
                if (!m.group(2).isEmpty()) to = Math.min(total - 1, Long.parseLong(m.group(2)));
            }
            if (from > to) return error(416, "Range Not Satisfiable", total);
            FileInputStream in = fd.createInputStream();
            long skipped = 0;
            while (skipped < from) {
                long n = in.skip(from - skipped);
                if (n <= 0) throw new IOException("could not seek to " + from);
                skipped += n;
            }
            Map<String, String> headers = new HashMap<>();
            headers.put("Accept-Ranges", "bytes");
            headers.put("Content-Length", String.valueOf(to - from + 1));
            headers.put("Cache-Control", "no-cache");
            boolean partial = range != null;
            if (partial) headers.put("Content-Range", "bytes " + from + "-" + to + "/" + total);
            return new WebResourceResponse("application/octet-stream", null, partial ? 206 : 200, partial ? "Partial Content" : "OK",
                headers, new Limited(in, to - from + 1));
        } catch (IOException e) {
            Log.w(TAG, "offline map read failed: " + e.getMessage());
            return error(404, "Not Found", -1);
        }
    }

    private static String header(WebResourceRequest request, String name) {
        for (Map.Entry<String, String> h : request.getRequestHeaders().entrySet()) {
            if (h.getKey().equalsIgnoreCase(name)) return h.getValue();
        }
        return null;
    }

    private static WebResourceResponse error(int code, String reason, long total) {
        Map<String, String> headers = new HashMap<>();
        if (total >= 0) headers.put("Content-Range", "bytes */" + total);
        return new WebResourceResponse("text/plain", "utf-8", code, reason, headers, new java.io.ByteArrayInputStream(new byte[0]));
    }

    /** Ends the stream after `left` bytes. */
    private static final class Limited extends FilterInputStream {
        private long left;

        Limited(InputStream in, long left) {
            super(in);
            this.left = left;
        }

        @Override
        public int read() throws IOException {
            if (left <= 0) return -1;
            int b = super.read();
            if (b >= 0) left--;
            return b;
        }

        @Override
        public int read(byte[] buf, int off, int len) throws IOException {
            if (left <= 0) return -1;
            int n = super.read(buf, off, (int) Math.min(len, left));
            if (n > 0) left -= n;
            return n;
        }
    }
}

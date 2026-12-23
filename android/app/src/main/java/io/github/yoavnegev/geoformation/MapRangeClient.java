package io.github.yoavnegev.geoformation;

import android.content.res.AssetFileDescriptor;
import android.util.Log;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import com.getcapacitor.Bridge;
import com.getcapacitor.BridgeWebViewClient;
import java.io.ByteArrayInputStream;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.channels.FileChannel;
import java.util.HashMap;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Serves byte ranges of the bundled offline map (data/israel.pmtiles, about 96 MB). The map reader asks for small
 * ranges at random offsets, one per tile.
 *
 * How the WebView treats a range request answered by shouldInterceptRequest (seen on Android 16, WebView 133):
 * it checks the range against stream.available(), skip()s the stream to the first byte, then reads until the
 * stream ends. So the stream returned here looks like the whole file to available() and skip(), and ends right
 * after the last requested byte; otherwise every tile would read the rest of the 96 MB.
 * The file is stored uncompressed in the APK (build.gradle noCompress), so skip() is a seek.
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
            if (from > to) {
                fd.close();
                return error(416, "Range Not Satisfiable", total);
            }
            Map<String, String> headers = new HashMap<>();
            headers.put("Accept-Ranges", "bytes");
            headers.put("Content-Length", String.valueOf(to - from + 1));
            headers.put("Cache-Control", "no-cache");
            boolean partial = range != null;
            if (partial) headers.put("Content-Range", "bytes " + from + "-" + to + "/" + total);
            return new WebResourceResponse("application/octet-stream", null, partial ? 206 : 200, partial ? "Partial Content" : "OK",
                headers, new RangeStream(fd, to));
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
        return new WebResourceResponse("text/plain", "utf-8", code, reason, headers, new ByteArrayInputStream(new byte[0]));
    }

    /** The asset from its first byte: available() and skip() see the whole file, reading ends after byte `last`. */
    static final class RangeStream extends InputStream {
        private final AssetFileDescriptor fd;
        private final FileInputStream in;
        private final FileChannel channel;
        private final long start, length, last;
        private long pos = 0; // offset within the asset

        RangeStream(AssetFileDescriptor fd, long last) throws IOException {
            this.fd = fd;
            this.in = new FileInputStream(fd.getFileDescriptor());
            this.channel = in.getChannel();
            this.start = fd.getStartOffset();
            this.length = fd.getLength();
            this.last = last;
            channel.position(start);
        }

        @Override
        public int available() {
            return (int) Math.min(Integer.MAX_VALUE, length - pos);
        }

        @Override
        public long skip(long n) throws IOException {
            long to = Math.max(0, Math.min(length, pos + n));
            long done = to - pos;
            pos = to;
            channel.position(start + pos);
            return done;
        }

        @Override
        public int read() throws IOException {
            byte[] one = new byte[1];
            return read(one, 0, 1) == 1 ? one[0] & 0xff : -1;
        }

        @Override
        public int read(byte[] buf, int off, int len) throws IOException {
            if (pos > last) return -1;
            int n = in.read(buf, off, (int) Math.min(len, last - pos + 1));
            if (n > 0) pos += n;
            return n;
        }

        @Override
        public void close() throws IOException {
            in.close();
            fd.close();
        }
    }
}

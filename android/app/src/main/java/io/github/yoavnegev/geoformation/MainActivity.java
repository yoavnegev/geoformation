package io.github.yoavnegev.geoformation;

import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    private ConnectivityManager.NetworkCallback netCallback;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        bridge.setWebViewClient(new MapRangeClient(bridge));
        watchNetwork();
    }

    // The WebView does not follow the network by itself: without this, navigator.onLine stays true in airplane mode.
    private void watchNetwork() {
        ConnectivityManager cm = getSystemService(ConnectivityManager.class);
        setOnline(isOnline(cm));
        netCallback = new ConnectivityManager.NetworkCallback() {
            @Override
            public void onAvailable(Network network) { setOnline(true); }

            @Override
            public void onLost(Network network) { setOnline(isOnline(cm)); }
        };
        cm.registerDefaultNetworkCallback(netCallback);
    }

    private static boolean isOnline(ConnectivityManager cm) {
        NetworkCapabilities caps = cm.getNetworkCapabilities(cm.getActiveNetwork());
        return caps != null && caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET);
    }

    private void setOnline(boolean online) {
        runOnUiThread(() -> bridge.getWebView().setNetworkAvailable(online));
    }

    @Override
    public void onDestroy() {
        if (netCallback != null) getSystemService(ConnectivityManager.class).unregisterNetworkCallback(netCallback);
        super.onDestroy();
    }
}

package ro.nibi.app;

import android.content.Intent;
import android.graphics.Color;
import android.graphics.Rect;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import androidx.activity.EdgeToEdge;
import androidx.activity.SystemBarStyle;
import com.getcapacitor.BridgeActivity;
import java.util.Arrays;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // Android brings a killed app back with the link that first opened it. That QR
        // code was dealt with long ago; new links arrive in a new intent.
        boolean again = (getIntent().getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0;
        if (savedInstanceState != null || again) getIntent().setData(null);
        super.onCreate(savedInstanceState);
        // Edge-to-edge with fully transparent bars and light icons in both system
        // themes: the page draws its own near-black background under them and pads
        // itself with env(safe-area-inset-*). "dark" also switches off the grey
        // contrast scrim Android would add behind three-button navigation.
        EdgeToEdge.enable(
            this,
            SystemBarStyle.dark(Color.TRANSPARENT),
            SystemBarStyle.dark(Color.TRANSPARENT)
        );
        // No white flash between the splash and the first paint of the WebView.
        getWindow().getDecorView().setBackgroundColor(Color.parseColor("#0E0B0C"));
        reserveCornersForTheApp();
    }

    /**
     * The two corner slices are dragged from the screen edge, where Android's back
     * gesture also lives. Android honours up to 200 dp per edge; each corner uses 120.
     */
    private void reserveCornersForTheApp() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return;
        View web = getBridge().getWebView();
        web.addOnLayoutChangeListener((v, l, t, r, b, ol, ot, or, ob) -> {
            int size = Math.round(120 * getResources().getDisplayMetrics().density);
            int w = r - l;
            int h = b - t;
            v.setSystemGestureExclusionRects(
                Arrays.asList(new Rect(0, 0, size, size), new Rect(w - size, h - size, w, h))
            );
        });
    }
}

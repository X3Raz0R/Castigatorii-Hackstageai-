package ro.nibi.app;

import android.graphics.Color;
import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import androidx.activity.SystemBarStyle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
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
        getWindow().getDecorView().setBackgroundColor(Color.parseColor("#050507"));
    }
}

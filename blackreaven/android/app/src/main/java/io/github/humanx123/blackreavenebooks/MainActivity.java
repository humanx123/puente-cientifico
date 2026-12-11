package io.github.humanx123.blackreavenebooks;

import com.getcapacitor.BridgeActivity;
import io.github.humanx123.blackreavenebooks.TorHttpPlugin;

public class MainActivity extends BridgeActivity {
    @Override public void onCreate(android.os.Bundle savedInstanceState) {
        registerPlugin(TorHttpPlugin.class);
        super.onCreate(savedInstanceState);
    }
}

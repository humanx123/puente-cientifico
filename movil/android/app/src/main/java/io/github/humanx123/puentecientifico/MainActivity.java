package io.github.humanx123.puentecientifico;

import android.os.Bundle;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(TorHttpPlugin.class);
        registerPlugin(TermuxPlugin.class);
        registerPlugin(ArchivosPlugin.class);
        super.onCreate(savedInstanceState);
    }
}

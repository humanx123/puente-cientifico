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
        // Android 15 dibuja la app bajo las barras del sistema: esta es la franja que queda detrás
        getWindow().getDecorView().setBackgroundColor(android.graphics.Color.parseColor("#111111"));
        androidx.core.view.WindowInsetsControllerCompat barras = androidx.core.view.WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        barras.setAppearanceLightStatusBars(false);
        barras.setAppearanceLightNavigationBars(false);
    }
}

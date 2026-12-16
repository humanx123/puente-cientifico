package io.github.humanx123.puentecientifico;

import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;

import androidx.core.content.ContextCompat;

import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import java.net.InetSocketAddress;
import java.net.Socket;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Servidor de IA propio en el teléfono: FreeLLMAPI con el comando «puente-ia» dentro de Termux.
 * Un toque abre Termux y ejecuta una de las órdenes fijas de abajo (instalar, activar, claves, actualizar…).
 * La página nunca puede mandar su propio comando. Cada teléfono crea su servidor: cuenta y clave únicas.
 */
@CapacitorPlugin(name = "Termux", permissions = {
        @Permission(alias = "termux", strings = { TermuxPlugin.RUN })
})
public class TermuxPlugin extends Plugin {
    static final String RUN = "com.termux.permission.RUN_COMMAND";
    private static final String TERMUX = "com.termux";
    static final String INSTALAR = "curl -fsSL https://humanx123.github.io/puente-cientifico/instalar/puente-ia-termux.sh | bash -s -- --botones";
    // Termux cierra la sesión en cuanto acaba la orden: sin una pausa nadie podría leer el resultado.
    private static final String PAUSA = "{ printf '\\nPulsa Enter para cerrar. '; read -r _ < /dev/tty; }";
    private static final Map<String, String> ORDENES = Map.of(
        "instalar", INSTALAR + " || " + PAUSA,
        // «Activar» también repara: sin el servidor, lo instala. El asistente termina conectando la app.
        "activar", "if command -v puente-ia >/dev/null; then puente-ia; else " + INSTALAR + "; fi || " + PAUSA,
        "iniciar", "puente-ia iniciar || " + PAUSA,
        "claves", "puente-ia claves || " + PAUSA,
        "conectar", "puente-ia conectar || " + PAUSA,
        "probar", "puente-ia probar; " + PAUSA,
        "panel", "puente-ia panel; " + PAUSA,
        "actualizar", "puente-ia actualizar && puente-ia conectar; " + PAUSA,
        "detener", "puente-ia detener; " + PAUSA
    );
    private final ExecutorService hilos = Executors.newSingleThreadExecutor();

    private PackageInfo termux() {
        try { return getContext().getPackageManager().getPackageInfo(TERMUX, 0); } catch (PackageManager.NameNotFoundException e) { return null; }
    }

    private static boolean responde(int puerto) {
        if (puerto < 1 || puerto > 65535) return false;
        try (Socket s = new Socket()) {
            s.connect(new InetSocketAddress("127.0.0.1", puerto), 700);
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    @PluginMethod
    public void estado(PluginCall call) {
        int puerto = call.getInt("puerto", 3001);
        hilos.execute(() -> {
            PackageInfo t = termux();
            JSObject r = new JSObject();
            r.put("instalado", t != null);
            r.put("play", t != null && t.versionName != null && t.versionName.contains("googleplay"));
            r.put("permiso", getPermissionState("termux") == PermissionState.GRANTED);
            r.put("enMarcha", responde(puerto));
            call.resolve(r);
        });
    }

    /** Copia texto al portapapeles (el comando de instalación, para pegarlo la primera vez). */
    @PluginMethod
    public void copiar(PluginCall call) {
        ClipboardManager cm = (ClipboardManager) getContext().getSystemService(Context.CLIPBOARD_SERVICE);
        cm.setPrimaryClip(ClipData.newPlainText("Puente Científico", call.getString("texto", INSTALAR)));
        call.resolve();
    }

    /** Abre Termux (o su página en F-Droid si no está instalado). */
    @PluginMethod
    public void abrir(PluginCall call) {
        if (mostrar()) { call.resolve(); return; }
        try {
            Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse("https://f-droid.org/packages/com.termux/")).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getActivity().startActivity(i);
            call.resolve();
        } catch (Exception e) {
            call.reject("No pude abrir Termux: " + e.getMessage());
        }
    }

    private boolean mostrar() {
        Intent i = getContext().getPackageManager().getLaunchIntentForPackage(TERMUX);
        if (i == null) return false;
        getActivity().startActivity(i);
        return true;
    }

    @PluginMethod
    public void ejecutar(PluginCall call) {
        if (!ORDENES.containsKey(call.getString("accion", ""))) { call.reject("Acción desconocida.", "desconocida"); return; }
        if (termux() == null) { call.reject("Termux no está instalado.", "falta"); return; }
        if (getPermissionState("termux") == PermissionState.GRANTED) lanzar(call); else requestPermissionForAlias("termux", call, "trasPermiso");
    }

    @PermissionCallback
    private void trasPermiso(PluginCall call) {
        if (getPermissionState("termux") == PermissionState.GRANTED) lanzar(call);
        else call.reject("Sin el permiso «Ejecutar comandos en Termux» la app no puede abrir el servidor. Actívalo en Ajustes de Android › Apps › Puente Científico › Permisos.", "permiso");
    }

    private void lanzar(PluginCall call) {
        Context c = getContext();
        Handler main = new Handler(Looper.getMainLooper());
        String vuelta = c.getPackageName() + ".TERMUX." + System.nanoTime();
        boolean[] hecho = { false };
        BroadcastReceiver respuesta = new BroadcastReceiver() {
            @Override
            public void onReceive(Context x, Intent i) {
                // Termux responde enseguida sólo cuando se niega; una orden que arrancó responde al terminar.
                Bundle b = i.getBundleExtra("result");
                String por = b == null ? null : b.getString("errmsg");
                int err = b == null ? -1 : b.getInt("err", -1);
                main.post(() -> {
                    if (hecho[0]) return;
                    hecho[0] = true;
                    if (err != -1 && por != null && !por.isEmpty()) call.reject(por, por.contains("allow-external-apps") ? "externas" : "rechazo");
                    else { mostrar(); call.resolve(); }
                });
            }
        };
        ContextCompat.registerReceiver(c, respuesta, new IntentFilter(vuelta), ContextCompat.RECEIVER_NOT_EXPORTED);
        int flags = PendingIntent.FLAG_ONE_SHOT | (Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0); // Termux añade el resultado
        Intent i = new Intent("com.termux.RUN_COMMAND").setClassName(TERMUX, "com.termux.app.RunCommandService")
            .putExtra("com.termux.RUN_COMMAND_PATH", "/data/data/com.termux/files/usr/bin/bash")
            .putExtra("com.termux.RUN_COMMAND_ARGUMENTS", new String[] { "-lc", ORDENES.get(call.getString("accion")) })
            .putExtra("com.termux.RUN_COMMAND_WORKDIR", "/data/data/com.termux/files/home")
            .putExtra("com.termux.RUN_COMMAND_BACKGROUND", false)
            .putExtra("com.termux.RUN_COMMAND_SESSION_ACTION", "0")
            .putExtra("com.termux.RUN_COMMAND_COMMAND_LABEL", "Puente Científico")
            .putExtra("com.termux.RUN_COMMAND_PENDING_INTENT", PendingIntent.getBroadcast(c, (int) System.nanoTime(), new Intent(vuelta).setPackage(c.getPackageName()), flags));
        try {
            ContextCompat.startForegroundService(c, i);
        } catch (RuntimeException e) {
            hecho[0] = true;
            c.unregisterReceiver(respuesta);
            call.reject(String.valueOf(e.getMessage()), "rechazo");
            return;
        }
        main.postDelayed(() -> {
            try { c.unregisterReceiver(respuesta); } catch (IllegalArgumentException e) { /* ya no estaba */ }
            if (hecho[0]) return;
            hecho[0] = true;
            mostrar();
            call.resolve();
        }, 2500);
    }
}

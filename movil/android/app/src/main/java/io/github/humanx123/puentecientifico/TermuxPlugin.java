package io.github.humanx123.puentecientifico;

import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;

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
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * FreeLLMAPI dentro del teléfono con Termux (guía oficial de FreeLLMAPI para Android).
 * La primera instalación la hace el usuario en Termux con el script de Puente Científico; después
 * la app inicia y detiene el servidor con el permiso RUN_COMMAND de Termux (lo concede el usuario).
 */
@CapacitorPlugin(name = "Termux", permissions = {
        @Permission(alias = "termux", strings = { "com.termux.permission.RUN_COMMAND" })
})
public class TermuxPlugin extends Plugin {
    private static final String TERMUX = "com.termux";
    private static final String CASA = "/data/data/com.termux/files/home";
    private static final int PUERTO = 3001;
    private final ExecutorService hilos = Executors.newSingleThreadExecutor();

    private boolean instalado() {
        try {
            getContext().getPackageManager().getPackageInfo(TERMUX, 0);
            return true;
        } catch (PackageManager.NameNotFoundException e) {
            return false;
        }
    }

    private static boolean enMarcha() {
        try (Socket s = new Socket()) {
            s.connect(new InetSocketAddress("127.0.0.1", PUERTO), 700);
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    @PluginMethod
    public void estado(PluginCall call) {
        hilos.execute(() -> {
            JSObject r = new JSObject();
            r.put("instalado", instalado());
            r.put("enMarcha", enMarcha());
            r.put("permiso", getPermissionState("termux") == PermissionState.GRANTED);
            r.put("puerto", PUERTO);
            call.resolve(r);
        });
    }

    /** Copia texto al portapapeles (el comando de instalación). */
    @PluginMethod
    public void copiar(PluginCall call) {
        ClipboardManager cm = (ClipboardManager) getContext().getSystemService(Context.CLIPBOARD_SERVICE);
        cm.setPrimaryClip(ClipData.newPlainText("Puente Científico", call.getString("texto", "")));
        call.resolve();
    }

    /** Abre Termux (o su página en F-Droid si no está instalado). */
    @PluginMethod
    public void abrir(PluginCall call) {
        try {
            Intent i = instalado() ? getContext().getPackageManager().getLaunchIntentForPackage(TERMUX) : null;
            if (i == null) i = new Intent(Intent.ACTION_VIEW, Uri.parse("https://f-droid.org/packages/com.termux/"));
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getActivity().startActivity(i);
            call.resolve();
        } catch (Exception e) {
            call.reject("No pude abrir Termux: " + e.getMessage());
        }
    }

    /** Ejecuta ~/freellmapi-iniciar.sh o ~/freellmapi-detener.sh en segundo plano dentro de Termux. */
    @PluginMethod
    public void ejecutar(PluginCall call) {
        if (!instalado()) { call.reject("Termux no está instalado."); return; }
        if (getPermissionState("termux") != PermissionState.GRANTED) {
            requestPermissionForAlias("termux", call, "trasPermiso");
            return;
        }
        lanzar(call);
    }

    @PermissionCallback
    private void trasPermiso(PluginCall call) {
        if (getPermissionState("termux") == PermissionState.GRANTED) lanzar(call);
        else call.reject("Sin el permiso «Ejecutar comandos en Termux» la app no puede iniciar FreeLLMAPI. Actívalo en Ajustes de Android › Apps › Puente Científico › Permisos.");
    }

    private void lanzar(PluginCall call) {
        String accion = "detener".equals(call.getString("accion")) ? "detener" : "iniciar";
        Intent i = new Intent();
        i.setClassName(TERMUX, "com.termux.app.RunCommandService");
        i.setAction("com.termux.RUN_COMMAND");
        i.putExtra("com.termux.RUN_COMMAND_PATH", CASA + "/freellmapi-" + accion + ".sh");
        i.putExtra("com.termux.RUN_COMMAND_WORKDIR", CASA);
        i.putExtra("com.termux.RUN_COMMAND_BACKGROUND", true);
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) getContext().startForegroundService(i);
            else getContext().startService(i);
            call.resolve();
        } catch (Exception e) {
            call.reject("Termux no aceptó la orden (" + e.getMessage() + "). Ejecuta de nuevo el instalador en Termux: activa «allow-external-apps».");
        }
    }
}

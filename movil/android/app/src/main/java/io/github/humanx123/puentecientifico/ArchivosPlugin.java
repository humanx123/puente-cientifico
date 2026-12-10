package io.github.humanx123.puentecientifico;

import android.content.ActivityNotFoundException;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;

import androidx.core.content.FileProvider;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;

/**
 * Guarda los libros exportados (EPUB/PDF): una copia en Descargas/Puente Cientifico (Android 10+)
 * y otra en la caché de la app para abrirla o compartirla con otras apps.
 */
@CapacitorPlugin(name = "Archivos")
public class ArchivosPlugin extends Plugin {
    private static final String CARPETA = "Puente Cientifico";

    private static String limpio(String nombre) {
        String n = nombre == null ? "documento" : nombre.replaceAll("[\\\\/:*?\"<>|]+", "_").trim();
        return n.isEmpty() ? "documento" : n;
    }

    @PluginMethod
    public void guardar(PluginCall call) {
        String nombre = limpio(call.getString("nombre"));
        String tipo = call.getString("tipo", "application/octet-stream");
        String datos = call.getString("datos", "");
        getBridge().execute(() -> {
            try {
                byte[] bytes = Base64.decode(datos, Base64.DEFAULT);
                File dir = new File(getContext().getCacheDir(), "exportes");
                if (!dir.exists() && !dir.mkdirs()) throw new Exception("No pude crear la carpeta temporal.");
                File f = new File(dir, nombre);
                try (FileOutputStream o = new FileOutputStream(f)) { o.write(bytes); }

                String descargas = null;
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    try {
                        ContentResolver cr = getContext().getContentResolver();
                        ContentValues v = new ContentValues();
                        v.put(MediaStore.Downloads.DISPLAY_NAME, nombre);
                        v.put(MediaStore.Downloads.MIME_TYPE, tipo);
                        v.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/" + CARPETA);
                        Uri u = cr.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
                        if (u != null) {
                            try (OutputStream o = cr.openOutputStream(u)) { if (o != null) o.write(bytes); }
                            descargas = "Descargas/" + CARPETA + "/" + nombre;
                        }
                    } catch (Exception e) {
                        descargas = null;
                    }
                }
                JSObject r = new JSObject();
                r.put("ruta", f.getAbsolutePath());
                r.put("descargas", descargas);
                r.put("tamano", bytes.length);
                call.resolve(r);
            } catch (Exception e) {
                call.reject("No pude guardar el archivo: " + e.getMessage());
            }
        });
    }

    private Uri uriDe(PluginCall call) {
        File f = new File(call.getString("ruta", ""));
        File base = new File(getContext().getCacheDir(), "exportes");
        if (!f.exists() || !f.getAbsolutePath().startsWith(base.getAbsolutePath())) return null;
        return FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", f);
    }

    @PluginMethod
    public void abrir(PluginCall call) {
        Uri u = uriDe(call);
        if (u == null) { call.reject("El archivo ya no existe; vuelve a exportarlo."); return; }
        Intent i = new Intent(Intent.ACTION_VIEW);
        i.setDataAndType(u, call.getString("tipo", "*/*"));
        i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
        try {
            getActivity().startActivity(Intent.createChooser(i, "Abrir con").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
            call.resolve();
        } catch (ActivityNotFoundException e) {
            call.reject("No hay ninguna app para abrir este tipo de archivo; instala un lector de EPUB o PDF.");
        }
    }

    @PluginMethod
    public void compartir(PluginCall call) {
        Uri u = uriDe(call);
        if (u == null) { call.reject("El archivo ya no existe; vuelve a exportarlo."); return; }
        Intent i = new Intent(Intent.ACTION_SEND);
        i.setType(call.getString("tipo", "*/*"));
        i.putExtra(Intent.EXTRA_STREAM, u);
        i.putExtra(Intent.EXTRA_TITLE, call.getString("nombre", ""));
        i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        try {
            getActivity().startActivity(Intent.createChooser(i, "Compartir o guardar"));
            call.resolve();
        } catch (ActivityNotFoundException e) {
            call.reject("No hay ninguna app para compartir el archivo.");
        }
    }
}

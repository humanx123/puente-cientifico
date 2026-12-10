package io.github.humanx123.puentecientifico;

import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.util.Base64;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.InetSocketAddress;
import java.net.Proxy;
import java.net.Socket;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Iterator;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Peticiones HTTP por Tor usando Orbot (el cliente oficial de Tor para Android) como proxy SOCKS5
 * en 127.0.0.1:9050. Solo lo usa el tráfico de literatura (LibGen, Z-Library, Sci-Hub) cuando el
 * usuario activa Tor. Los nombres se resuelven dentro de Tor (el proxy recibe el nombre, no la IP).
 */
@CapacitorPlugin(name = "TorHttp")
public class TorHttpPlugin extends Plugin {
    private static final String ORBOT = "org.torproject.android";
    private static final int PUERTO_SOCKS = 9050;
    private static final int MAX_BYTES = 150 * 1024 * 1024;
    private final ExecutorService hilos = Executors.newFixedThreadPool(4);

    private boolean instalado() {
        try {
            getContext().getPackageManager().getPackageInfo(ORBOT, 0);
            return true;
        } catch (PackageManager.NameNotFoundException e) {
            return false;
        }
    }

    private static boolean puertoAbierto() {
        try (Socket s = new Socket()) {
            s.connect(new InetSocketAddress("127.0.0.1", PUERTO_SOCKS), 800);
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
            r.put("listo", puertoAbierto());
            r.put("puerto", PUERTO_SOCKS);
            call.resolve(r);
        });
    }

    /** Pide a Orbot que arranque (acción pública de Orbot para otras apps) y, si hace falta, lo abre. */
    @PluginMethod
    public void iniciar(PluginCall call) {
        if (!instalado()) {
            call.reject("Orbot no está instalado.");
            return;
        }
        Intent i = new Intent("org.torproject.android.intent.action.START");
        i.setPackage(ORBOT);
        i.putExtra("org.torproject.android.intent.extra.PACKAGE_NAME", getContext().getPackageName());
        getContext().sendBroadcast(i);
        if (call.getBoolean("abrir", false)) {
            Intent abrir = getContext().getPackageManager().getLaunchIntentForPackage(ORBOT);
            if (abrir != null) {
                abrir.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                getContext().startActivity(abrir);
            }
        }
        call.resolve();
    }

    @PluginMethod
    public void instalar(PluginCall call) {
        Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse("market://details?id=" + ORBOT));
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try {
            getContext().startActivity(i);
        } catch (Exception e) {
            Intent web = new Intent(Intent.ACTION_VIEW, Uri.parse("https://play.google.com/store/apps/details?id=" + ORBOT));
            web.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(web);
        }
        call.resolve();
    }

    /** { url, metodo?, cabeceras?, cuerpo?, binario?, tiempo? } → { status, url, tipo, data } */
    @PluginMethod
    public void pedir(PluginCall call) {
        hilos.execute(() -> {
            HttpURLConnection c = null;
            try {
                String url = call.getString("url");
                if (url == null || !(url.startsWith("https://") || url.startsWith("http://"))) {
                    call.reject("Dirección no válida.");
                    return;
                }
                String metodo = call.getString("metodo", "GET");
                String cuerpo = call.getString("cuerpo");
                boolean binario = call.getBoolean("binario", false);
                int tiempo = call.getInt("tiempo", 60000);
                JSObject cab = call.getObject("cabeceras", new JSObject());
                Proxy proxy = new Proxy(Proxy.Type.SOCKS, new InetSocketAddress("127.0.0.1", PUERTO_SOCKS));

                // Redirecciones a mano (HttpURLConnection no sigue cambios de http↔https)
                for (int saltos = 0; ; saltos++) {
                    c = (HttpURLConnection) new URL(url).openConnection(proxy);
                    c.setInstanceFollowRedirects(false);
                    c.setConnectTimeout(tiempo);
                    c.setReadTimeout(tiempo);
                    c.setRequestMethod(metodo);
                    Iterator<String> k = cab.keys();
                    while (k.hasNext()) {
                        String n = k.next();
                        c.setRequestProperty(n, cab.getString(n));
                    }
                    if (cuerpo != null && "POST".equals(metodo)) {
                        c.setDoOutput(true);
                        try (OutputStream o = c.getOutputStream()) {
                            o.write(cuerpo.getBytes(StandardCharsets.UTF_8));
                        }
                    }
                    int st = c.getResponseCode();
                    String destino = c.getHeaderField("Location");
                    if (st >= 300 && st < 400 && destino != null && saltos < 8) {
                        url = new URL(new URL(url), destino).toString();
                        c.disconnect();
                        if (st != 307 && st != 308) { metodo = "GET"; cuerpo = null; }
                        continue;
                    }
                    InputStream in = st >= 400 ? c.getErrorStream() : c.getInputStream();
                    ByteArrayOutputStream buf = new ByteArrayOutputStream();
                    if (in != null) {
                        byte[] b = new byte[65536];
                        int n;
                        while ((n = in.read(b)) > 0) {
                            buf.write(b, 0, n);
                            if (buf.size() > MAX_BYTES) throw new Exception("El archivo es demasiado grande.");
                        }
                        in.close();
                    }
                    JSObject r = new JSObject();
                    r.put("status", st);
                    r.put("url", url);
                    r.put("tipo", c.getContentType() == null ? "" : c.getContentType());
                    r.put("data", binario ? Base64.encodeToString(buf.toByteArray(), Base64.NO_WRAP)
                            : new String(buf.toByteArray(), StandardCharsets.UTF_8));
                    call.resolve(r);
                    return;
                }
            } catch (Exception e) {
                String m = e.getMessage() == null ? e.getClass().getSimpleName() : e.getMessage();
                call.reject(puertoAbierto() ? "Error por Tor: " + m : "Tor no está conectado (abre Orbot y pulsa «Iniciar»).");
            } finally {
                if (c != null) c.disconnect();
            }
        });
    }
}

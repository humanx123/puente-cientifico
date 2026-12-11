package io.github.humanx123.blackreavenebooks;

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

/** Small Orbot SOCKS bridge used only for repository searches and ebook downloads. */
@CapacitorPlugin(name = "TorHttp")
public class TorHttpPlugin extends Plugin {
    private static final String ORBOT = "org.torproject.android";
    private static final int SOCKS_PORT = 9050;
    private static final int MAX_BYTES = 150 * 1024 * 1024;
    private final ExecutorService workers = Executors.newFixedThreadPool(3);

    private boolean installed() {
        try { getContext().getPackageManager().getPackageInfo(ORBOT, 0); return true; }
        catch (PackageManager.NameNotFoundException e) { return false; }
    }
    private static boolean ready() {
        try (Socket s = new Socket()) { s.connect(new InetSocketAddress("127.0.0.1", SOCKS_PORT), 800); return true; }
        catch (Exception e) { return false; }
    }

    @PluginMethod public void estado(PluginCall call) {
        workers.execute(() -> { JSObject r = new JSObject(); r.put("instalado", installed()); r.put("listo", ready()); r.put("puerto", SOCKS_PORT); call.resolve(r); });
    }
    @PluginMethod public void iniciar(PluginCall call) {
        if (!installed()) { call.reject("Orbot no está instalado."); return; }
        Intent start = new Intent("org.torproject.android.intent.action.START").setPackage(ORBOT);
        start.putExtra("org.torproject.android.intent.extra.PACKAGE_NAME", getContext().getPackageName());
        getContext().sendBroadcast(start);
        if (call.getBoolean("abrir", false)) {
            Intent launch = getContext().getPackageManager().getLaunchIntentForPackage(ORBOT);
            if (launch != null) { launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK); getContext().startActivity(launch); }
        }
        call.resolve();
    }
    @PluginMethod public void instalar(PluginCall call) {
        Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse("market://details?id=" + ORBOT)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try { getContext().startActivity(i); }
        catch (Exception e) { getContext().startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse("https://play.google.com/store/apps/details?id=" + ORBOT)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); }
        call.resolve();
    }
    @PluginMethod public void pedir(PluginCall call) {
        workers.execute(() -> {
            HttpURLConnection c = null;
            try {
                String url = call.getString("url");
                if (url == null || !(url.startsWith("https://") || url.startsWith("http://"))) throw new Exception("Dirección no válida.");
                String method = call.getString("metodo", "GET"), body = call.getString("cuerpo");
                boolean binary = call.getBoolean("binario", false);
                int timeout = call.getInt("tiempo", 60000);
                JSObject headers = call.getObject("cabeceras", new JSObject());
                Proxy proxy = new Proxy(Proxy.Type.SOCKS, new InetSocketAddress("127.0.0.1", SOCKS_PORT));
                for (int hops = 0; ; hops++) {
                    c = (HttpURLConnection) new URL(url).openConnection(proxy);
                    c.setInstanceFollowRedirects(false); c.setConnectTimeout(timeout); c.setReadTimeout(timeout); c.setRequestMethod(method);
                    Iterator<String> keys = headers.keys();
                    while (keys.hasNext()) { String key = keys.next(); c.setRequestProperty(key, headers.getString(key)); }
                    if (body != null && "POST".equals(method)) { c.setDoOutput(true); try (OutputStream out = c.getOutputStream()) { out.write(body.getBytes(StandardCharsets.UTF_8)); } }
                    int status = c.getResponseCode(); String location = c.getHeaderField("Location");
                    if (status >= 300 && status < 400 && location != null && hops < 8) {
                        url = new URL(new URL(url), location).toString(); c.disconnect();
                        if (status != 307 && status != 308) { method = "GET"; body = null; } continue;
                    }
                    InputStream in = status >= 400 ? c.getErrorStream() : c.getInputStream();
                    ByteArrayOutputStream bytes = new ByteArrayOutputStream();
                    if (in != null) { byte[] chunk = new byte[65536]; int n; while ((n = in.read(chunk)) > 0) { bytes.write(chunk, 0, n); if (bytes.size() > MAX_BYTES) throw new Exception("El archivo supera 150 MB."); } in.close(); }
                    JSObject result = new JSObject(); result.put("status", status); result.put("url", url);
                    result.put("tipo", c.getContentType() == null ? "" : c.getContentType());
                    result.put("data", binary ? Base64.encodeToString(bytes.toByteArray(), Base64.NO_WRAP) : new String(bytes.toByteArray(), StandardCharsets.UTF_8));
                    call.resolve(result); return;
                }
            } catch (Exception e) { call.reject(ready() ? "Error por Tor: " + e.getMessage() : "Tor no está conectado (abre Orbot y pulsa Iniciar)."); }
            finally { if (c != null) c.disconnect(); }
        });
    }
}

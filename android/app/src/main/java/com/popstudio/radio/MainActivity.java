package com.popstudio.radio;

import android.os.Bundle;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.speech.tts.Voice;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebSettings;
import android.webkit.WebView;
import com.getcapacitor.BridgeActivity;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import org.json.JSONObject;

public class MainActivity extends BridgeActivity {
  private TextToSpeech tts;
  private volatile boolean ttsReady = false;
  private final List<Voice> maleEnglishVoices = new ArrayList<>();
  private final List<Voice> femaleEnglishVoices = new ArrayList<>();
  private final List<Voice> allEnglishVoices = new ArrayList<>();

  @Override
  public void onCreate(Bundle savedInstanceState) {
    super.onCreate(savedInstanceState);

    configureWebViewForMedia();
    initAndroidTts();
  }

  private void configureWebViewForMedia() {
    if (getBridge() == null) return;
    WebView webView = getBridge().getWebView();
    if (webView == null) return;

    WebSettings settings = webView.getSettings();
    settings.setMediaPlaybackRequiresUserGesture(false);
    settings.setDomStorageEnabled(true);
    settings.setJavaScriptCanOpenWindowsAutomatically(true);
    settings.setMixedContentMode(WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE);

    String ua = settings.getUserAgentString();
    if (ua != null && ua.contains("; wv")) {
      settings.setUserAgentString(ua.replace("; wv", ""));
    }

    CookieManager.getInstance().setAcceptThirdPartyCookies(webView, true);
    webView.addJavascriptInterface(new NativeTtsBridge(), "PopStudioAndroidTts");
  }

  private void initAndroidTts() {
    tts = new TextToSpeech(this, status -> {
      if (status != TextToSpeech.SUCCESS) {
        ttsReady = false;
        return;
      }

      try {
        int langRes = tts.setLanguage(Locale.US);
        if (langRes == TextToSpeech.LANG_MISSING_DATA || langRes == TextToSpeech.LANG_NOT_SUPPORTED) {
          tts.setLanguage(Locale.ENGLISH);
        }
      } catch (Exception ignored) {
        // Keep default locale
      }

      collectEnglishVoices();
      ttsReady = true;
    });

    tts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
      @Override
      public void onStart(String utteranceId) {
        emitTtsEvent(utteranceId, "start");
      }

      @Override
      public void onDone(String utteranceId) {
        emitTtsEvent(utteranceId, "done");
      }

      @Override
      public void onError(String utteranceId) {
        emitTtsEvent(utteranceId, "error");
      }

      @Override
      public void onError(String utteranceId, int errorCode) {
        emitTtsEvent(utteranceId, "error");
      }

      @Override
      public void onStop(String utteranceId, boolean interrupted) {
        emitTtsEvent(utteranceId, "stop");
      }
    });
  }

  private void collectEnglishVoices() {
    maleEnglishVoices.clear();
    femaleEnglishVoices.clear();
    allEnglishVoices.clear();
    try {
      Set<Voice> voices = tts.getVoices();
      if (voices == null) return;
      for (Voice voice : voices) {
        if (voice == null || voice.getLocale() == null) continue;
        if (!"en".equalsIgnoreCase(voice.getLocale().getLanguage())) continue;
        if (voice.isNetworkConnectionRequired()) continue;

        allEnglishVoices.add(voice);
        String name = voice.getName() != null ? voice.getName().toLowerCase(Locale.ROOT) : "";
        if (name.contains("female") || name.contains("tpf") || name.contains("sfg") || name.contains("iob")) {
          femaleEnglishVoices.add(voice);
        } else if (name.contains("male") || name.contains("iom") || name.contains("iol") || name.contains("tpc")) {
          maleEnglishVoices.add(voice);
        }
      }
    } catch (Exception ignored) {
      // Fall back to default engine voice
    }
  }

  private Voice pickVoiceForHost(String gender, int slotIndex) {
    if ("female".equalsIgnoreCase(gender) && !femaleEnglishVoices.isEmpty()) {
      return femaleEnglishVoices.get(Math.abs(slotIndex) % femaleEnglishVoices.size());
    }
    if ("male".equalsIgnoreCase(gender) && !maleEnglishVoices.isEmpty()) {
      return maleEnglishVoices.get(Math.abs(slotIndex) % maleEnglishVoices.size());
    }
    if (allEnglishVoices.size() > 1) {
      return allEnglishVoices.get(Math.abs(slotIndex) % allEnglishVoices.size());
    }
    if (!allEnglishVoices.isEmpty()) {
      return allEnglishVoices.get(0);
    }
    return null;
  }

  private void emitTtsEvent(String utteranceId, String status) {
    if (getBridge() == null) return;
    WebView webView = getBridge().getWebView();
    if (webView == null) return;
    final String safeId = JSONObject.quote(utteranceId == null ? "" : utteranceId);
    final String safeStatus = JSONObject.quote(status == null ? "done" : status);
    webView.post(() -> webView.evaluateJavascript(
      "window.__popStudioNativeTtsEvent && window.__popStudioNativeTtsEvent(" + safeId + "," + safeStatus + ");",
      null
    ));
  }

  @Override
  public void onDestroy() {
    if (tts != null) {
      try {
        tts.stop();
        tts.shutdown();
      } catch (Exception ignored) {
        // Ignore shutdown errors
      }
      tts = null;
    }
    super.onDestroy();
  }

  private class NativeTtsBridge {
    @JavascriptInterface
    public boolean isReady() {
      return tts != null && ttsReady;
    }

    @JavascriptInterface
    public void speak(
      final String text,
      final float rate,
      final float pitch,
      final String utteranceId,
      final String gender,
      final int slotIndex
    ) {
      if (tts == null || !ttsReady || text == null || text.trim().isEmpty()) {
        emitTtsEvent(utteranceId, "error");
        return;
      }

      try {
        Voice chosen = pickVoiceForHost(gender, slotIndex);
        if (chosen != null) {
          tts.setVoice(chosen);
        }
        tts.setSpeechRate(Math.max(0.65f, Math.min(1.5f, rate)));
        tts.setPitch(Math.max(0.65f, Math.min(1.45f, pitch)));

        Bundle params = new Bundle();
        params.putFloat(TextToSpeech.Engine.KEY_PARAM_VOLUME, 1.0f);
        int result = tts.speak(text, TextToSpeech.QUEUE_FLUSH, params, utteranceId);
        if (result == TextToSpeech.ERROR) {
          emitTtsEvent(utteranceId, "error");
        }
      } catch (Exception e) {
        emitTtsEvent(utteranceId, "error");
      }
    }

    @JavascriptInterface
    public void stop() {
      if (tts != null) {
        try {
          tts.stop();
        } catch (Exception ignored) {
          // Ignore
        }
      }
    }
  }
}

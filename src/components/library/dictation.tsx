"use client";
import { Mic, Square } from "lucide-react";
import { useRef, useState, useEffect, useLayoutEffect } from "react";
import { Tap } from "@/components/live/controls";

interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: (event: {
    results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }>;
  }) => void;
  onerror: (event: { error: string }) => void;
  onend: () => void;
}
type Constructor = new () => Recognition;
function nativeSpeech() {
  const browser = window as Window & {
    SpeechRecognition?: Constructor;
    webkitSpeechRecognition?: Constructor;
  };
  return browser.SpeechRecognition ?? browser.webkitSpeechRecognition;
}
const errors: Record<string, string> = {
  "not-allowed": "Microphone permission denied.",
  "service-not-allowed": "Speech service blocked.",
  "audio-capture": "Microphone unavailable.",
  "no-speech": "No speech detected.",
  network: "Speech service network unavailable.",
  aborted: "Dictation interrupted.",
};

export function Dictation({
  value,
  change,
  recording,
}: {
  value: string;
  change: (s: string) => void;
  recording: (v: boolean) => void;
}) {
  const active = useRef<Recognition | null>(null);
  const latest = useRef({ value, change, recording });
  useLayoutEffect(() => {
    latest.current = { value, change, recording };
  });
  const [supported, setSupported] = useState(false);
  const [listening, setListening] = useState(false);
  const [message, setMessage] = useState("");
  const [interim, setInterim] = useState("");
  useEffect(() => {
    queueMicrotask(() => setSupported(!!nativeSpeech()));
    function cancel() {
      const r = active.current;
      active.current = null;
      if (r) {
        r.abort();
        setListening(false);
        latest.current.recording(false);
        setInterim("");
        setMessage(errors.aborted);
      }
    }
    window.addEventListener("pagehide", cancel);
    return () => {
      window.removeEventListener("pagehide", cancel);
      cancel();
    };
  }, []);
  function start() {
    const Speech = nativeSpeech();
    if (!Speech || active.current) return;
    let count = 0;
    function finish(reason: string) {
      const r = active.current;
      active.current = null;
      setMessage(reason);
      setListening(false);
      latest.current.recording(false);
      setInterim("");
      if (reason) r?.abort();
    }
    try {
      const r = new Speech();
      active.current = r;
      r.lang = "en-US";
      r.continuous = true;
      r.interimResults = true;
      r.onresult = ({ results }) => {
        if (active.current !== r) return;
        const list = Array.from(results);
        const final = list.slice(count).filter((x) => x.isFinal);
        setInterim(
          list
            .filter((x) => !x.isFinal)
            .map((x) => x[0].transcript)
            .join(" "),
        );
        const addition = final
          .map((x) => x[0].transcript.trim())
          .filter(Boolean)
          .join(" ");
        count += final.length;
        if (!addition) return;
        const draft = latest.current;
        const text = draft.value + (draft.value.trim() ? "\n" : "") + addition;
        if (text.length > 4000) {
          finish("Street text is full. Shorten it and retry.");
          return;
        }
        draft.value = text;
        draft.change(text);
      };
      r.onerror = ({ error }) => {
        if (active.current === r)
          finish(errors[error] ?? "Speech recognition failed.");
      };
      r.onend = () => {
        if (active.current === r) finish(count ? "" : errors["no-speech"]);
      };
      setMessage("");
      setListening(true);
      recording(true);
      r.start();
    } catch {
      finish("Cannot start speech recognition.");
    }
  }
  if (!supported)
    return (
      <p className="text-xs text-muted-foreground">
        Browser speech unavailable. Type or use keyboard dictation.
      </p>
    );
  return (
    <div className="space-y-1">
      <Tap
        className="flex items-center gap-2 text-primary"
        onClick={() => {
          const r = active.current;
          if (!r) return start();
          try {
            r.stop();
          } catch {
            r.onerror({ error: "aborted" });
          }
        }}
      >
        {listening ? (
          <Square size={16} className="fill-destructive text-destructive" />
        ) : (
          <Mic size={18} />
        )}
        {listening
          ? "Stop dictation"
          : message
            ? "Retry dictation"
            : "Start dictation"}
      </Tap>
      <div role="status" className="break-words text-sm">
        {listening ? "Listening… " + interim : message}
      </div>
      <p className="text-xs text-muted-foreground">
        Your browser may send speech to its provider. Dictate synthetic examples
        only, or type instead. Review the words before converting.
      </p>
    </div>
  );
}

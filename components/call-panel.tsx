"use client";

import { useCallback, useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";
import { createPortal } from "react-dom";
import { Mic, MicOff, Phone, PhoneOff, Video, VideoOff, MonitorUp, X } from "lucide-react";
import { acknowledgeIncomingCall, getIncomingCalls, getCallSignals, getCallIceServers, sendCallSignal, startCall, updateCallStatus } from "@/app/actions/chat";
import { CALL_RING_TIMEOUT_MS } from "@/lib/call-settings";
import { canTransition, connectionAction, connectedTime } from "@/lib/call-media.mjs";
import styles from "./call-panel.module.css";
import {playCallTone} from "@/lib/call-ringtone";

type Kind = "audio" | "video";
type Person = { id: string; name: string };
type Incoming = { id: number; callerId: string; callerName: string; kind: string; createdAt: Date };
type Phase = "preparing" | "calling" | "ringing" | "connecting" | "active" | "reconnecting";
type View = { name: string; kind: Kind; phase: Phase };
type CurrentCall = {
  id: number | null;
  phase: Phase;
  pc?: RTCPeerConnection;
  local?: MediaStream;
  remote?: MediaStream;
  polling: boolean;
  cursor: number;
  ice: RTCIceCandidateInit[];
  timer?: ReturnType<typeof setTimeout>;
  connectionTimer?: ReturnType<typeof setTimeout>;
  establishedAt?: number;
  switchingCamera?: boolean;
  facing?: "user" | "environment";
  share?: { stream: MediaStream; sender: RTCRtpSender; camera: MediaStreamTrack };
  sharingPending?: boolean;
};
export type CallPanelHandle = { start: (partner: Person, kind: Kind) => void };
type Props = {
  partnerId?: string;
  partnerName?: string;
  partnerOnline?: boolean;
  headerTarget?: HTMLElement | null;
  actionsRef?: Ref<CallPanelHandle>;
  events?: EventSource | null;
};

function splitTime(seconds: number) {
  return `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
}
function failure(error: unknown, kind: Kind) {
  if (error instanceof DOMException) {
    if (error.name === "NotAllowedError" || error.name === "SecurityError") return `Allow access to your ${kind === "video" ? "camera and microphone" : "microphone"} in your browser, then try again.`;
    if (error.name === "NotFoundError" || error.name === "NotReadableError") return `Check that your ${kind === "video" ? "camera and microphone are connected and available" : "microphone is connected and available"}.`;
  }
  return error instanceof Error ? error.message : "The call couldn’t start. Try again.";
}

export default function CallPanel({ partnerId, partnerName, headerTarget, actionsRef, events }: Props) {
  const [incoming, setIncoming] = useState<Incoming | null>(null);
  const [view, setView] = useState<View | null>(null);
  const hasCall = view !== null;
  const [error, setError] = useState("");
  const [muted, setMuted] = useState(false);
  const [cameraOff, setCameraOff] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [sharingBusy, setSharingBusy] = useState(false);
  const [sharePreview, setSharePreview] = useState<MediaStream | null>(null);
  const [shareSupported, setShareSupported] = useState(false);
  useEffect(() => setShareSupported(Boolean(navigator.mediaDevices?.getDisplayMedia)), []);
  const [cameraSwitching, setCameraSwitching] = useState(false);
  const [playbackBlocked, setPlaybackBlocked] = useState(false);
  const [local, setLocal] = useState<MediaStream | null>(null);
  const [remote, setRemote] = useState<MediaStream | null>(null);
  const [connectedAt, setConnectedAt] = useState<number | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const current = useRef<CurrentCall | null>(null);
  const mounted = useRef(true);
  const ignored = useRef(new Set<number>());
  const acknowledged = useRef(0);
  const incomingPoll = useRef(false);
  const incomingValue = useRef<Incoming | null>(null);
  const localVideo = useRef<HTMLVideoElement>(null);
  const remoteVideo = useRef<HTMLVideoElement>(null);
  const remoteAudio = useRef<HTMLAudioElement>(null);

  const phase = useCallback((call: CurrentCall, next: Phase) => {
    if (current.current !== call || !canTransition(call.phase, next)) return;
    call.phase = next;
    if (next === "active") {
      clearTimeout(call.timer);
      clearTimeout(call.connectionTimer);
      call.connectionTimer = undefined;
      call.establishedAt = connectedTime(call.establishedAt ?? null, Date.now());
      setConnectedAt(call.establishedAt);
    }
    setView(view => view ? { ...view, phase: next } : view);
  }, []);

  const release = useCallback((call: CurrentCall) => {
    if (current.current !== call) return;
    current.current = null;
    clearTimeout(call.timer);
    clearTimeout(call.connectionTimer);
    call.share?.stream.getTracks().forEach(track => track.stop());
    call.share = undefined;
    call.pc?.close();
    call.local?.getTracks().forEach(track => track.stop());
    if (!mounted.current) return;
    setView(null);
    setLocal(null);
    setRemote(null);
    setMuted(false);
    setCameraOff(false);
    setSharing(false);
    setSharingBusy(false);
    setSharePreview(null);
    setCameraSwitching(false);
    setPlaybackBlocked(false);
    setConnectedAt(null);
    setElapsed(0);
  }, []);

  const finish = useCallback((call: CurrentCall, status: "ended" | "rejected" | "missed", notice?: string) => {
    if (current.current !== call) return;
    if (call.id !== null) ignored.current.add(call.id);
    release(call);
    if (notice) setError(notice);
    if (call.id !== null) void updateCallStatus(call.id, status).then(()=>window.dispatchEvent(new Event("chat-call-history-changed"))).catch(() => undefined);
  }, [release]);

  const dismissIncoming = useCallback((id: number) => {
    ignored.current.add(id);
    if (incomingValue.current?.id === id) incomingValue.current = null;
    setIncoming(previous => previous?.id === id ? null : previous);
  }, []);

  const refreshIncoming = useCallback(async () => {
    if (!mounted.current || incomingPoll.current || current.current) return;
    incomingPoll.current = true;
    try {
      const list = await getIncomingCalls();
      if (!mounted.current || current.current) return;
      const next = list.find(item => !ignored.current.has(item.id)) ?? null;
      incomingValue.current = next;
      setIncoming(previous => previous?.id === next?.id ? previous : next);
      if (next && acknowledged.current !== next.id) {
        acknowledged.current = next.id;
        void acknowledgeIncomingCall(next.id).catch(() => {
          if (acknowledged.current === next.id) acknowledged.current = 0;
        });
      }
    } catch {
      // Keep the current prompt through temporary network interruptions.
    } finally {
      incomingPoll.current = false;
    }
  }, []);

  const pollSignals = useCallback(async (call: CurrentCall) => {
    const { id, pc } = call;
    if (id === null || !pc || current.current !== call || call.polling) return;
    call.polling = true;
    try {
      const signals = await getCallSignals(id, call.cursor);
      for (const signal of signals) {
        if (current.current !== call) break;
        call.cursor = Math.max(call.cursor, signal.id);
        if (signal.kind === "status") {
          const { status } = JSON.parse(signal.payload) as { status?: string };
          if (status === "ringing") phase(call, "ringing");
          if (status === "accepted" && !call.establishedAt) {
            phase(call, "connecting");
            clearTimeout(call.timer);
            call.timer = setTimeout(() => finish(call, "ended", "Couldn’t connect the call. Try again."), CALL_RING_TIMEOUT_MS);
          }
          if (status === "ended" || status === "rejected" || status === "missed") {
            release(call);
            setError(status === "rejected" ? "The call was declined." : status === "missed" ? "No answer." : "The call ended.");
          }
          continue;
        }
        try {
          if (signal.kind === "offer" && pc.signalingState === "stable") {
            await pc.setRemoteDescription(JSON.parse(signal.payload) as RTCSessionDescriptionInit);
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            if (current.current !== call) break;
            const saved = await sendCallSignal({ callId: id, kind: "answer", payload: JSON.stringify(pc.localDescription) });
            if (!saved.ok) throw new Error(saved.error || "Couldn’t answer the call.");
          } else if (signal.kind === "answer" && pc.signalingState === "have-local-offer") {
            await pc.setRemoteDescription(JSON.parse(signal.payload) as RTCSessionDescriptionInit);
          } else if (signal.kind === "ice") {
            const candidate = JSON.parse(signal.payload) as RTCIceCandidateInit;
            if (pc.remoteDescription) await pc.addIceCandidate(candidate);
            else call.ice.push(candidate);
          }
          if (pc.remoteDescription && call.ice.length) {
            for (const candidate of call.ice.splice(0)) {
              await pc.addIceCandidate(candidate).catch(() => undefined);
            }
          }
        } catch {
          if (current.current === call && signal.kind !== "ice") {
            finish(call, "ended", "Couldn’t connect the call. Try again.");
          }
        }
      }
    } catch {
      // Long-poll and event callbacks retry on transport failures.
    } finally {
      call.polling = false;
    }
  }, [finish, phase, release]);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      const call = current.current;
      if (call) release(call);
    };
  }, [release]);

  useEffect(() => {
    const onEvent = () => {
      const call = current.current;
      if (call) void pollSignals(call);
      else void refreshIncoming();
    };
    events?.addEventListener("incoming-call", onEvent);
    events?.addEventListener("call", onEvent);
    events?.addEventListener("ready", onEvent);
    window.addEventListener("focus", onEvent);
    window.addEventListener("online", onEvent);
    void refreshIncoming();
    const timer = setInterval(() => void refreshIncoming(), events ? 8000 : 4500);
    return () => {
      events?.removeEventListener("incoming-call", onEvent);
      events?.removeEventListener("call", onEvent);
      events?.removeEventListener("ready", onEvent);
      window.removeEventListener("focus", onEvent);
      window.removeEventListener("online", onEvent);
      clearInterval(timer);
    };
  }, [events, pollSignals, refreshIncoming]);

  useEffect(() => {
    if (!hasCall) return;
    const timer = setInterval(() => {
      if (current.current) void pollSignals(current.current);
    }, 1350);
    return () => clearInterval(timer);
  }, [hasCall, pollSignals]);

  useEffect(() => {
    if (connectedAt === null) return;
    const tick = () => setElapsed(Math.floor((Date.now() - connectedAt) / 1000));
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [connectedAt]);

  useEffect(() => {
    if (!incoming || view) return;
    const expiresAt = new Date(incoming.createdAt).getTime() + CALL_RING_TIMEOUT_MS;
    const timer = setTimeout(() => dismissIncoming(incoming.id), Math.max(0, expiresAt - Date.now()));
    let stop: (() => void) | undefined;
    try {
      const selected = localStorage.getItem("chat-ringtone") || "classic";
      const custom = localStorage.getItem("chat-custom-ringtone");
      if (selected === "custom" && custom) {
        const audio = new Audio(custom);
        audio.loop = true;
        void audio.play().catch(() => undefined);
        stop = () => audio.pause();
      } else {
        const context = new AudioContext();
        const play=()=>playCallTone(context,selected);
        void context.resume().catch(()=>undefined);
        play();
        const pulse=setInterval(()=>{if(context.state==="running")play()},2400);
        stop = () => { clearInterval(pulse); void context.close().catch(() => undefined); };
      }
    } catch {
      // The visual incoming prompt works even if the browser blocks autoplay.
    }
    return () => { clearTimeout(timer); stop?.(); };
  }, [dismissIncoming, incoming, view]);

  // Quiet ring-back only once the other app has actually acknowledged ringing.
  useEffect(()=>{
    if(view?.phase!=="ringing")return;
    let context:AudioContext|undefined;let timer:ReturnType<typeof setInterval>|undefined;
    try{
      context=new AudioContext();const ctx=context;
      void ctx.resume().catch(()=>undefined);
      playCallTone(ctx,"ringback");
      timer=setInterval(()=>{if(ctx.state==="running")playCallTone(ctx,"ringback")},2600);
    }catch{/* Browser autoplay may be unavailable. */}
    return()=>{clearInterval(timer);if(context)void context.close().catch(()=>undefined)};
  },[view?.phase]);

  useEffect(() => {
    if (localVideo.current) localVideo.current.srcObject = sharePreview || local;
  }, [local, sharePreview]);
  useEffect(() => {
    const element = remoteVideo.current || remoteAudio.current;
    if (!element || !remote) return;
    let cancelled = false;
    element.srcObject = remote;
    void element.play().then(() => {
      if (!cancelled) setPlaybackBlocked(false);
    }).catch(() => {
      if (!cancelled) setPlaybackBlocked(true);
    });
    return () => { cancelled = true; };
  }, [remote, view?.kind]);

  async function resumePlayback() {
    const call = current.current;
    const element = remoteVideo.current || remoteAudio.current;
    if (!call || !element) return;
    try {
      await element.play();
      if (current.current === call) setPlaybackBlocked(false);
    } catch {
      if (current.current === call) setPlaybackBlocked(true);
    }
  }

  async function createPeer(call: CurrentCall, stream: MediaStream) {
    const iceServers = await getCallIceServers();
    if (current.current !== call || call.id === null) throw new Error("Call cancelled.");
    const id = call.id;
    const pc = new RTCPeerConnection({ iceServers });
    call.pc = pc;
    stream.getTracks().forEach(track => pc.addTrack(track, stream));
    pc.ontrack = event => {
      if (current.current !== call) return;
      const stream = event.streams[0];
      if (stream) {
        call.remote = stream;
      } else {
        call.remote ||= new MediaStream();
        call.remote.addTrack(event.track);
      }
      setRemote(call.remote);
    };
    pc.onicecandidate = event => {
      if (event.candidate && current.current === call) {
        void sendCallSignal({ callId: id, kind: "ice", payload: JSON.stringify(event.candidate.toJSON()) }).catch(() => undefined);
      }
    };
    pc.onconnectionstatechange = () => {
      if (current.current !== call) return;
      const action = connectionAction(pc.connectionState, !!call.establishedAt);
      if (action === "connected") {
        phase(call, "active");
        setError("");
      } else if (action === "failed") {
        finish(call, "ended", call.establishedAt ? "The connection dropped. Try calling again." : "Couldn’t connect the call. Try another network or try again.");
      } else if (action === "recover") {
        if (call.establishedAt) phase(call, "reconnecting");
        if (!call.connectionTimer) call.connectionTimer = setTimeout(() => {
          finish(call, "ended", "The connection dropped. Try calling again.");
        }, 20000);
      }
    };
    return pc;
  }

  function reserve(name: string, kind: Kind, id: number | null) {
    if (current.current) return null;
    const call: CurrentCall = { id, phase: "preparing", polling: false, cursor: 0, ice: [] };
    current.current = call;
    setError("");
    setView({ name, kind, phase: "preparing" });
    return call;
  }

  async function getMedia(call: CurrentCall, kind: Kind) {
    if (!navigator.mediaDevices?.getUserMedia || !window.RTCPeerConnection) throw new Error("Calls aren't supported in this browser. Try an up-to-date browser over HTTPS.");
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: kind === "video" ? { facingMode: "user" } : false });
    if (current.current !== call) {
      stream.getTracks().forEach(track => track.stop());
      throw new Error("Call cancelled.");
    }
    call.local = stream;
    call.facing = stream.getVideoTracks()[0]?.getSettings().facingMode === "environment" ? "environment" : "user";
    setLocal(stream);
    return stream;
  }

  async function callPerson(partner: Person, kind: Kind) {
    if (incomingValue.current) return;
    const call = reserve(partner.name, kind, null);
    if (!call) return;
    try {
      const stream = await getMedia(call, kind);
      const created = await startCall(partner.id, kind);
      if (!created.ok || !("callId" in created) || !created.callId) throw new Error(created.error || "The call couldn’t start.");
      const id = created.callId;
      if (current.current !== call) {
        void updateCallStatus(id, "ended").catch(() => undefined);
        return;
      }
      call.id = id;
      window.dispatchEvent(new Event("chat-call-history-changed"));
      const pc = await createPeer(call, stream);
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      if (current.current !== call) return;
      phase(call, "calling");
      call.timer = setTimeout(() => finish(call, "missed", "No answer."), CALL_RING_TIMEOUT_MS);
      const sent = await sendCallSignal({ callId: id, kind: "offer", payload: JSON.stringify(pc.localDescription) });
      if (!sent.ok) throw new Error(sent.error || "The call couldn’t start.");
      void pollSignals(call);
    } catch (error) {
      finish(call, "ended", failure(error, kind));
    }
  }

  async function accept(item: Incoming) {
    const kind = item.kind === "video" ? "video" : "audio";
    const call = reserve(item.callerName, kind, item.id);
    if (!call) return;
    dismissIncoming(item.id);
    try {
      const stream = await getMedia(call, kind);
      await createPeer(call, stream);
      const result = await updateCallStatus(item.id, "accepted");
      window.dispatchEvent(new Event("chat-call-history-changed"));
      if (!result.ok) throw new Error(result.error || "This call cannot be answered.");
      if (current.current !== call) return;
      phase(call, "connecting");
      call.timer = setTimeout(() => finish(call, "ended", "Couldn’t connect the call. Try again."), CALL_RING_TIMEOUT_MS);
      void pollSignals(call);
    } catch (error) {
      finish(call, "rejected", failure(error, kind));
    }
  }

  function decline(item: Incoming) {
    dismissIncoming(item.id);
    void updateCallStatus(item.id, "rejected").then(()=>window.dispatchEvent(new Event("chat-call-history-changed"))).catch(() => setError("Couldn’t decline this call."));
  }
  function toggleMute() {
    if (!current.current?.local) return;
    current.current.local.getAudioTracks().forEach(track => { track.enabled = muted; });
    setMuted(!muted);
  }
  function toggleCamera() {
    if (!current.current?.local || current.current.share || current.current.sharingPending) return;
    current.current.local.getVideoTracks().forEach(track => { track.enabled = cameraOff; });
    setCameraOff(!cameraOff);
  }

  async function switchCamera() {
    const call = current.current;
    const previous = call?.local?.getVideoTracks()[0];
    const sender = call?.pc?.getSenders().find(item => item.track === previous);
    if (!call || !previous || !sender || call.switchingCamera || call.share || call.sharingPending || cameraOff) return;
    call.switchingCamera = true;
    setCameraSwitching(true);
    let nextStream: MediaStream | undefined;
    try {
      const facing = call.facing === "environment" ? "user" : "environment";
      nextStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { exact: facing } }, audio: false });
      const track = nextStream.getVideoTracks()[0];
      if (!track || current.current !== call) return;
      await sender.replaceTrack(track);
      if (current.current !== call) return;
      call.local = new MediaStream([...call.local!.getAudioTracks(), track]);
      call.facing = facing;
      previous.stop();
      setLocal(call.local);
      nextStream = undefined;
      setError("");
    } catch {
      if (current.current === call) setError("Couldn’t switch cameras. The current camera is still selected.");
    } finally {
      nextStream?.getTracks().forEach(track => track.stop());
      call.switchingCamera = false;
      if (current.current === call) setCameraSwitching(false);
    }
  }

  async function stopSharing(call: CurrentCall) {
    const share = call.share;
    if (!share || call.sharingPending) return;
    // Stop sending the screen immediately even if a camera restoration fails.
    call.sharingPending = true;
    setSharingBusy(true);
    share.stream.getTracks().forEach(track => track.stop());
    try {
      await share.sender.replaceTrack(share.camera);
      if (current.current === call) setError("");
    } catch {
      if (current.current === call) {
        finish(call, "ended", "Screen sharing stopped, but your camera could not be restored. Start a new call.");
      }
    } finally {
      call.share = undefined;
      call.sharingPending = false;
      if (current.current === call) {
        setSharePreview(null);
        setSharing(false);
        setSharingBusy(false);
      }
    }
  }

  async function startSharing() {
    const call = current.current;
    const camera = call?.local?.getVideoTracks()[0];
    const sender = call?.pc?.getSenders().find(item => item.track === camera);
    if (!call || call.phase !== "active" || !camera || !sender || call.sharingPending || call.share || call.switchingCamera || !navigator.mediaDevices?.getDisplayMedia) return;
    call.sharingPending = true;
    setSharingBusy(true);
    let capture: MediaStream | undefined;
    let replaced = false;
    try {
      // The browser's explicit screen/window/tab picker runs only on user click.
      capture = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
      const track = capture.getVideoTracks()[0];
      if (!track || track.readyState === "ended" || current.current !== call) return;
      await sender.replaceTrack(track);
      replaced = true;
      if (current.current !== call) return;
      call.share = { stream: capture, sender, camera };
      capture = undefined;
      setSharing(true);
      setSharePreview(call.share.stream);
      setError("");
      track.addEventListener("ended", () => { if (current.current === call) void stopSharing(call); }, { once: true });
      // A capture can end while replaceTrack is still awaiting.
      call.sharingPending = false;
      if (String(track.readyState) === "ended") void stopSharing(call);
    } catch {
      if (current.current === call) {
        if (replaced) finish(call, "ended", "Screen sharing stopped unexpectedly. Start a new call.");
        else setError("Screen sharing was cancelled or is unavailable. Your camera remains selected.");
      }
    } finally {
      capture?.getTracks().forEach(track => track.stop());
      if (!call.share || !call.sharingPending) {
        call.sharingPending = false;
        if (current.current === call) setSharingBusy(false);
      }
    }
  }

  useImperativeHandle(actionsRef, () => ({ start: (partner, kind) => { void callPerson(partner, kind); } }));

  return <>
    {partnerId && headerTarget ? createPortal(
      <div className={styles.controls} role="group" aria-label="Conversation calling">
        <button type="button" onClick={() => void callPerson({ id: partnerId, name: partnerName || "Contact" }, "audio")} disabled={Boolean(view || incoming)} data-action-icon="voice" aria-label="Start voice call" title="Voice call"><Phone size={19} aria-hidden /></button>
        <button type="button" onClick={() => void callPerson({ id: partnerId, name: partnerName || "Contact" }, "video")} disabled={Boolean(view || incoming)} data-action-icon="video" aria-label="Start video call" title="Video call"><Video size={21} aria-hidden /></button>
      </div>,
      headerTarget
    ) : null}
    {incoming && !view ? createPortal(<div className={styles.fullCall}>
      <div className={styles.callScreen} role="alertdialog" aria-modal="true" aria-labelledby="incoming-call-title" aria-describedby="incoming-call-name">
        <div className="call-orb">{incoming.kind === "video" ? <Video size={32} aria-hidden /> : <Phone size={30} aria-hidden />}</div>
        <h2 id="incoming-call-title">Incoming {incoming.kind === "video" ? "video" : "voice"} call</h2>
        <p id="incoming-call-name">{incoming.callerName} is calling you.</p>
        <div className={styles.fullActions}>
          <button type="button" onClick={() => decline(incoming)} className="reject-call"><PhoneOff size={17} aria-hidden /> Decline</button>
          <button type="button" onClick={() => void accept(incoming)} className="accept-call"><Phone size={17} aria-hidden /> Answer</button>
        </div>
      </div>
    </div>, document.body) : null}
    {view ? createPortal(<div className={styles.fullCall}>
      <div className={styles.callScreen} role="dialog" aria-modal="true" aria-labelledby="current-call-title">
        <div className={styles.callHeading}><h2 id="current-call-title">{view.name}</h2>
        <p aria-live="polite">{view.kind === "video" ? "Video" : "Voice"} call · {view.phase === "preparing" ? "Checking permissions…" : view.phase === "calling" ? "Calling…" : view.phase === "ringing" ? "Ringing…" : view.phase === "connecting" ? "Connecting…" : view.phase === "reconnecting" ? "Reconnecting…" : "Connected"}</p>
        {(view.phase === "active" || view.phase === "reconnecting") ? <p className={styles.timer} role="timer">{splitTime(elapsed)}</p> : null}
        </div>
        {view.kind === "video" ? <div className={styles.fullVideo}>
          {remote ? <video ref={remoteVideo} autoPlay playsInline /> : <div className={styles.videoWaiting}>Waiting for the other person…</div>}
          {(sharePreview || (local && !cameraOff)) ? <video className={styles.selfPreview} ref={element => { localVideo.current = element; if (element) element.srcObject = sharePreview || local; }} autoPlay muted playsInline /> : null}
        </div> : <div className={styles.voiceStage}><div className={styles.avatarOrb}><Phone size={48} aria-hidden /></div><audio ref={remoteAudio} autoPlay /></div>}
        {error ? <p className={styles.shareIndicator} role="status">{error}</p> : null}
        {sharing ? <p className={styles.shareIndicator} role="status">You are sharing your screen</p> : null}
        {playbackBlocked ? <button type="button" className={styles.resumePlayback} onClick={() => void resumePlayback()}>Tap to hear the call</button> : null}
        <div className={styles.fullActions}>
          <button type="button" onClick={toggleMute} disabled={!local} aria-pressed={muted}>{muted ? <MicOff size={17} aria-hidden /> : <Mic size={17} aria-hidden />} {muted ? "Unmute" : "Mute"}</button>
          {view.kind === "video" ? <button type="button" onClick={toggleCamera} disabled={!local || cameraSwitching || sharing || sharingBusy} aria-pressed={cameraOff}>{cameraOff ? <Video size={17} aria-hidden /> : <VideoOff size={17} aria-hidden />} {cameraOff ? "Camera on" : "Camera off"}</button> : null}
          {view.kind === "video" && view.phase === "active" ? <button type="button" onClick={() => void switchCamera()} disabled={!local || cameraOff || cameraSwitching || sharing || sharingBusy}>{cameraSwitching ? "Switching…" : "Switch camera"}</button> : null}
          {view.kind === "video" && (sharing || (shareSupported && view.phase === "active")) ? <button type="button" onClick={() => { if (sharing && current.current) void stopSharing(current.current); else void startSharing(); }} disabled={sharingBusy || cameraSwitching} aria-pressed={sharing}><MonitorUp size={18} aria-hidden /> {sharing ? "Stop sharing" : sharingBusy ? "Opening picker…" : "Share screen"}</button> : null}
          <button type="button" className="reject-call" onClick={() => { if (current.current) finish(current.current, "ended"); }}><PhoneOff size={17} aria-hidden /> End call</button>
        </div>
      </div>
    </div>, document.body) : null}
    {error && !view ? <div className="call-error" role="status">{error}<button type="button" onClick={() => setError("")} aria-label="Dismiss call notice"><X size={17} aria-hidden /></button></div> : null}
  </>;
}

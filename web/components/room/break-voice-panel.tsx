"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Mic, MicOff, Phone, PhoneOff, Video, VideoOff, VolumeX } from "lucide-react";
import type { IncomingMessage } from "@/lib/ws-client";
import type { RoomParticipant } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

interface BreakVoicePanelProps {
  isBreak: boolean;
  currentUserId?: string;
  participants: RoomParticipant[];
  isOwner: boolean;
  lastVoiceSignal: IncomingMessage | null;
  sendVoiceEvent: (
    type: "voice_join" | "voice_leave" | "voice_mute_user" | "webrtc_offer" | "webrtc_answer" | "webrtc_ice",
    payload: Record<string, unknown>
  ) => void;
}

interface RemotePeer {
  userId: string;
  stream: MediaStream;
  cameraEnabled: boolean;
}

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [{ urls: "stun:stun.l.google.com:19302" }],
};

function MediaTile({
  stream,
  muted,
  showVideo,
}: Readonly<{ stream: MediaStream; muted: boolean; showVideo: boolean }>) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.srcObject = stream;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = stream;
    }
  }, [stream]);

  return (
    <>
      <audio autoPlay ref={audioRef} muted={muted} />
      {showVideo && (
        <video
          autoPlay
          playsInline
          ref={videoRef}
          muted={muted}
          className="h-20 w-28 rounded-lg border border-rust-brown-200 bg-muted object-cover"
        />
      )}
    </>
  );
}

export function BreakVoicePanel({
  isBreak,
  currentUserId,
  participants,
  isOwner,
  lastVoiceSignal,
  sendVoiceEvent,
}: Readonly<BreakVoicePanelProps>) {
  const [joined, setJoined] = useState(false);
  const [micEnabled, setMicEnabled] = useState(true);
  const [cameraEnabled, setCameraEnabled] = useState(false);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [voiceUsers, setVoiceUsers] = useState<Set<string>>(new Set());
  const [remotePeers, setRemotePeers] = useState<Record<string, RemotePeer>>({});
  const [locallyMutedUsers, setLocallyMutedUsers] = useState<Set<string>>(new Set());
  const [voiceError, setVoiceError] = useState<string | null>(null);

  const localStreamRef = useRef<MediaStream | null>(null);
  const cameraCaptureStreamRef = useRef<MediaStream | null>(null);
  const peerMapRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const pendingIceRef = useRef<Map<string, RTCIceCandidateInit[]>>(new Map());
  const negotiatingPeersRef = useRef<Set<string>>(new Set());
  const joinedRef = useRef(false);

  const usersById = useMemo(
    () =>
      participants.reduce<Record<string, RoomParticipant>>((acc, user) => {
        acc[user.id] = user;
        return acc;
      }, {}),
    [participants]
  );

  const closePeer = useCallback((remoteUserId: string) => {
    const pc = peerMapRef.current.get(remoteUserId);
    if (pc) {
      pc.close();
      peerMapRef.current.delete(remoteUserId);
    }
    pendingIceRef.current.delete(remoteUserId);
    negotiatingPeersRef.current.delete(remoteUserId);
    setRemotePeers((prev) => {
      if (!prev[remoteUserId]) return prev;
      const next = { ...prev };
      delete next[remoteUserId];
      return next;
    });
  }, []);

  const leaveCall = useCallback(
    (broadcast: boolean) => {
      if (broadcast) {
        sendVoiceEvent("voice_leave", {});
      }
      peerMapRef.current.forEach((pc) => pc.close());
      peerMapRef.current.clear();
      setRemotePeers({});
      setVoiceUsers(new Set());
      setLocallyMutedUsers(new Set());
      setVoiceError(null);
      localStreamRef.current?.getTracks().forEach((track) => track.stop());
      localStreamRef.current = null;
      cameraCaptureStreamRef.current?.getTracks().forEach((track) => track.stop());
      cameraCaptureStreamRef.current = null;
      setLocalStream(null);
      setJoined(false);
      setMicEnabled(true);
      setCameraEnabled(false);
    },
    [sendVoiceEvent]
  );

  const ensureLocalStream = useCallback(async () => {
    if (localStreamRef.current) return localStreamRef.current;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: cameraEnabled,
      });
      localStreamRef.current = stream;
      setLocalStream(stream);
      stream.getAudioTracks().forEach((track) => {
        track.enabled = micEnabled;
      });
      setVoiceError(null);
      return stream;
    } catch {
      setVoiceError("Could not access microphone/camera. Please allow permissions and try again.");
      throw new Error("media_access_failed");
    }
  }, [cameraEnabled, micEnabled]);

  const flushPendingIce = useCallback(async (remoteUserId: string, pc: RTCPeerConnection) => {
    const queued = pendingIceRef.current.get(remoteUserId);
    if (!queued || queued.length === 0) return;
    for (const candidate of queued) {
      await pc.addIceCandidate(new RTCIceCandidate(candidate));
    }
    pendingIceRef.current.delete(remoteUserId);
  }, []);

  const createPeerConnection = useCallback(
    async (remoteUserId: string) => {
      const stream = await ensureLocalStream();
      const pc = new RTCPeerConnection(RTC_CONFIG);

      stream.getTracks().forEach((track) => {
        pc.addTrack(track, stream);
      });

      pc.onicecandidate = (event) => {
        if (!event.candidate) return;
        sendVoiceEvent("webrtc_ice", {
          target_user_id: remoteUserId,
          candidate: event.candidate.toJSON(),
        });
      };

      pc.ontrack = (event) => {
        const [streamFromTrack] = event.streams;
        if (!streamFromTrack) return;
        setRemotePeers((prev) => ({
          ...prev,
          [remoteUserId]: {
            userId: remoteUserId,
            stream: streamFromTrack,
            cameraEnabled: streamFromTrack.getVideoTracks().length > 0,
          },
        }));
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === "failed" || pc.connectionState === "disconnected" || pc.connectionState === "closed") {
          closePeer(remoteUserId);
        }
      };

      pc.onnegotiationneeded = () => {
        // Negotiation is explicitly driven by signaling handlers to avoid glare.
      };

      peerMapRef.current.set(remoteUserId, pc);
      return pc;
    },
    [closePeer, ensureLocalStream, sendVoiceEvent]
  );

  const startCall = useCallback(async () => {
    if (!isBreak || !currentUserId) return;
    try {
      await ensureLocalStream();
      setJoined(true);
      setVoiceUsers((prev) => new Set(prev).add(currentUserId));
      sendVoiceEvent("voice_join", {});
      setVoiceError(null);
    } catch {
      // Error state is handled by ensureLocalStream.
    }
  }, [currentUserId, ensureLocalStream, isBreak, sendVoiceEvent]);

  const toggleMic = useCallback(() => {
    const nextEnabled = !micEnabled;
    setMicEnabled(nextEnabled);
    localStreamRef.current?.getAudioTracks().forEach((track) => {
      track.enabled = nextEnabled;
    });
  }, [micEnabled]);

  const toggleCamera = useCallback(async () => {
    const nextEnabled = !cameraEnabled;
    setCameraEnabled(nextEnabled);
    const stream = localStreamRef.current;
    if (!stream || !joined) return;

    if (!nextEnabled) {
      stream.getVideoTracks().forEach((track) => {
        track.stop();
        stream.removeTrack(track);
      });
      cameraCaptureStreamRef.current?.getTracks().forEach((track) => track.stop());
      cameraCaptureStreamRef.current = null;
      peerMapRef.current.forEach((pc) => {
        pc.getSenders()
          .filter((sender) => sender.track?.kind === "video")
          .forEach((sender) => {
            sender.replaceTrack(null).catch(() => {
              // Some browsers may reject replaceTrack(null) during teardown.
            });
          });
      });
      return;
    }

    try {
      const videoStream = await navigator.mediaDevices.getUserMedia({ video: true });
      cameraCaptureStreamRef.current = videoStream;
      const [videoTrack] = videoStream.getVideoTracks();
      if (!videoTrack) return;
      stream.addTrack(videoTrack);
      peerMapRef.current.forEach((pc) => {
        const videoSender = pc.getSenders().find((sender) => sender.track?.kind === "video");
        if (videoSender) {
          void videoSender.replaceTrack(videoTrack);
        } else {
          pc.addTrack(videoTrack, stream);
        }
      });
      setVoiceError(null);
    } catch {
      setCameraEnabled(false);
      setVoiceError("Could not enable camera. Check browser permissions and try again.");
    }
  }, [cameraEnabled, joined]);

  useEffect(() => {
    joinedRef.current = joined;
  }, [joined]);

  useEffect(() => {
    return () => {
      leaveCall(joinedRef.current);
    };
  }, [leaveCall]);

  useEffect(() => {
    if (!isBreak && joined) {
      queueMicrotask(() => leaveCall(true));
    }
  }, [isBreak, joined, leaveCall]);

  useEffect(() => {
    if (!lastVoiceSignal || !currentUserId) return;
    const senderId = String(lastVoiceSignal.payload.user_id ?? "");
    if (!senderId) return;

    const handleSignal = async () => {
      if (lastVoiceSignal.type === "voice_join") {
        setVoiceUsers((prev) => {
          const next = new Set(prev);
          next.add(senderId);
          return next;
        });
        if (!joined || senderId === currentUserId) return;
        if (negotiatingPeersRef.current.has(senderId)) return;
        const pc = peerMapRef.current.get(senderId) ?? (await createPeerConnection(senderId));
        if (pc.signalingState !== "stable") return;
        negotiatingPeersRef.current.add(senderId);
        try {
          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          sendVoiceEvent("webrtc_offer", {
            target_user_id: senderId,
            sdp: offer.sdp,
            description_type: offer.type,
          });
        } finally {
          negotiatingPeersRef.current.delete(senderId);
        }
      }

      if (lastVoiceSignal.type === "voice_leave") {
        setVoiceUsers((prev) => {
          const next = new Set(prev);
          next.delete(senderId);
          return next;
        });
        closePeer(senderId);
      }

      if (lastVoiceSignal.type === "voice_mute_user") {
        const targetUserId =
          typeof lastVoiceSignal.payload.target_user_id === "string"
            ? lastVoiceSignal.payload.target_user_id
            : "";
        if (targetUserId === currentUserId) {
          setMicEnabled(false);
          localStreamRef.current?.getAudioTracks().forEach((track) => {
            track.enabled = false;
          });
        }
      }

      if (!joined || senderId === currentUserId) return;

      if (lastVoiceSignal.type === "webrtc_offer") {
        const targetUserId =
          typeof lastVoiceSignal.payload.target_user_id === "string"
            ? lastVoiceSignal.payload.target_user_id
            : "";
        if (targetUserId !== currentUserId) return;
        const sdp = lastVoiceSignal.payload.sdp;
        const descriptionType = lastVoiceSignal.payload.description_type;
        if (typeof sdp !== "string" || typeof descriptionType !== "string") return;

        const pc = peerMapRef.current.get(senderId) ?? (await createPeerConnection(senderId));
        await pc.setRemoteDescription({ type: descriptionType as RTCSdpType, sdp });
        await flushPendingIce(senderId, pc);
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        sendVoiceEvent("webrtc_answer", {
          target_user_id: senderId,
          sdp: answer.sdp,
          description_type: answer.type,
        });
      }

      if (lastVoiceSignal.type === "webrtc_answer") {
        const targetUserId =
          typeof lastVoiceSignal.payload.target_user_id === "string"
            ? lastVoiceSignal.payload.target_user_id
            : "";
        if (targetUserId !== currentUserId) return;
        const sdp = lastVoiceSignal.payload.sdp;
        const descriptionType = lastVoiceSignal.payload.description_type;
        if (typeof sdp !== "string" || typeof descriptionType !== "string") return;

        const pc = peerMapRef.current.get(senderId);
        if (!pc) return;
        await pc.setRemoteDescription({ type: descriptionType as RTCSdpType, sdp });
        await flushPendingIce(senderId, pc);
      }

      if (lastVoiceSignal.type === "webrtc_ice") {
        const targetUserId =
          typeof lastVoiceSignal.payload.target_user_id === "string"
            ? lastVoiceSignal.payload.target_user_id
            : "";
        if (targetUserId !== currentUserId) return;
        const candidate = lastVoiceSignal.payload.candidate;
        if (!candidate || typeof candidate !== "object") return;
        const parsedCandidate = candidate as RTCIceCandidateInit;
        const pc = peerMapRef.current.get(senderId);
        if (!pc || !pc.remoteDescription) {
          const existing = pendingIceRef.current.get(senderId) ?? [];
          existing.push(parsedCandidate);
          pendingIceRef.current.set(senderId, existing);
          return;
        }
        await pc.addIceCandidate(new RTCIceCandidate(parsedCandidate));
      }
    };

    handleSignal().catch(() => {
      setVoiceError("Voice call connection had a temporary issue. Retrying automatically...");
    });
  }, [closePeer, createPeerConnection, currentUserId, flushPendingIce, joined, lastVoiceSignal, sendVoiceEvent]);

  const voiceMembers = useMemo(
    () => Array.from(voiceUsers).filter((userId) => userId !== currentUserId),
    [voiceUsers, currentUserId]
  );

  return (
    <Card className="mt-6 w-full max-w-3xl rounded-2xl border-rust-brown-200 bg-card/95 shadow-sm">
      <CardContent className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-rust-brown-900">Break Voice Call</h3>
            <p className="text-xs text-muted-foreground">
              {isBreak
                ? "Voice and camera are enabled during break."
                : "Voice chat unlocks automatically when break starts."}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {joined ? (
              <>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={toggleMic}
                  aria-label={micEnabled ? "Mute microphone" : "Unmute microphone"}
                >
                  {micEnabled ? <Mic className="size-4" /> : <MicOff className="size-4" />}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void toggleCamera()}
                  aria-label={cameraEnabled ? "Turn camera off" : "Turn camera on"}
                >
                  {cameraEnabled ? <Video className="size-4" /> : <VideoOff className="size-4" />}
                </Button>
                <Button type="button" size="sm" variant="destructive" onClick={() => leaveCall(true)}>
                  <PhoneOff className="size-4" />
                  Leave
                </Button>
              </>
            ) : (
              <Button type="button" size="sm" disabled={!isBreak || !currentUserId} onClick={() => void startCall()}>
                <Phone className="size-4" />
                Join call
              </Button>
            )}
          </div>
        </div>

        {joined && (
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-rust-brown-200 p-3">
              <p className="text-xs font-medium text-rust-brown-900">Your stream</p>
              <div className="mt-2">
                {localStream ? (
                  <MediaTile stream={localStream} muted showVideo={cameraEnabled} />
                ) : (
                  <p className="text-xs text-muted-foreground">Audio connected.</p>
                )}
              </div>
            </div>

            <div className="rounded-xl border border-rust-brown-200 p-3">
              <p className="text-xs font-medium text-rust-brown-900">Participants in call</p>
              <div className="mt-2 space-y-2">
                {voiceMembers.length === 0 ? (
                  <p className="text-xs text-muted-foreground">Waiting for others to join...</p>
                ) : (
                  voiceMembers.map((memberId) => {
                    const peer = remotePeers[memberId];
                    const username = usersById[memberId]?.username ?? "Unknown";
                    const isLocallyMuted = locallyMutedUsers.has(memberId);
                    return (
                      <div
                        key={memberId}
                        className="flex items-center justify-between rounded-lg border border-rust-brown-200 px-2 py-1.5"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-foreground">{username}</p>
                          {peer?.stream && (
                            <MediaTile
                              stream={peer.stream}
                              muted={isLocallyMuted}
                              showVideo={peer.cameraEnabled}
                            />
                          )}
                        </div>
                        <div className="flex items-center gap-1">
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            className="size-7"
                            aria-label={`Toggle local mute for ${username}`}
                            onClick={() =>
                              setLocallyMutedUsers((prev) => {
                                const next = new Set(prev);
                                if (next.has(memberId)) {
                                  next.delete(memberId);
                                } else {
                                  next.add(memberId);
                                }
                                return next;
                              })
                            }
                            title="Mute locally"
                          >
                            <VolumeX className="size-4" />
                          </Button>
                          {isOwner && (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => sendVoiceEvent("voice_mute_user", { target_user_id: memberId })}
                            >
                              Mute
                            </Button>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        )}
        {voiceError && <p className="mt-3 text-xs text-destructive">{voiceError}</p>}
      </CardContent>
    </Card>
  );
}

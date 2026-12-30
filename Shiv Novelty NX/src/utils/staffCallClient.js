/**
 * Staff Call WebRTC + Socket.IO Voice Client (Web POS & Web Customer Display)
 */
import { io } from 'socket.io-client';
import { getBackendConfig } from '../config/apiConfig';

const DEFAULT_ICE_SERVERS = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun.cloudflare.com:3478' },
];

export function getSocketOrigin() {
  const cfg = getBackendConfig();
  return String(cfg?.url || 'https://shri-ram-clothing-2-0-1.onrender.com').replace(/\/+$/, '');
}

export class StaffCallVoiceSession {
  constructor({ onStatus, onRemoteStream, onCallUpdate, onError } = {}) {
    this.onStatus = onStatus || (() => {});
    this.onRemoteStream = onRemoteStream || (() => {});
    this.onCallUpdate = onCallUpdate || (() => {});
    this.onError = onError || (() => {});
    this.socket = null;
    this.pc = null;
    this.localStream = null;
    this.callId = null;
    this.muted = false;
    this.role = 'customer';
    this.pendingIce = [];
  }

  _ensureSocket() {
    if (this.socket && this.socket.connected) return this.socket;
    this.socket = io(`${getSocketOrigin()}/staff-calls`, {
      transports: ['websocket', 'polling'],
      reconnection: true,
    });
    return this.socket;
  }

  async _createPeerConnection() {
    if (this.pc) return this.pc;
    const pc = new RTCPeerConnection({ iceServers: DEFAULT_ICE_SERVERS });
    this.pc = pc;
    if (this.role === 'customer') {
      try {
        this.localStream = await navigator.mediaDevices.getUserMedia({
          audio: true,
          video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
        });
        this.localStream.getTracks().forEach((t) => pc.addTrack(t, this.localStream));
      } catch {
        try {
          this.localStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
          this.localStream.getTracks().forEach((t) => pc.addTrack(t, this.localStream));
        } catch {
          this.onError('Microphone access unavailable — staff can still see your bag.');
        }
      }
    } else {
      try {
        this.localStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
        this.localStream.getTracks().forEach((t) => pc.addTrack(t, this.localStream));
      } catch {
        this.onError('Microphone access unavailable.');
      }
    }
    pc.ontrack = (ev) => {
      const [stream] = ev.streams || [];
      if (stream) this.onRemoteStream(stream);
    };
    pc.onicecandidate = (ev) => {
      if (ev.candidate && this.callId && this.socket) {
        this.socket.emit('sc:webrtc_ice', {
          callId: this.callId,
          candidate: ev.candidate.toJSON ? ev.candidate.toJSON() : ev.candidate,
          from: this.role,
        });
      }
    };
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'connected') this.onStatus('connected');
      else if (pc.connectionState === 'failed' || pc.connectionState === 'closed') this.onStatus('ended');
    };
    return pc;
  }

  async startCustomerCall({ counterKey, counterLabel, customerName, customerPhone, cartSnapshot, cartTotal, paymentMethod }) {
    this.role = 'customer';
    this.onStatus('ringing');
    const origin = getSocketOrigin();
    const res = await fetch(`${origin}/api/staff-calls/initiate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        counter_key: counterKey || 'main-counter',
        counter_label: counterLabel || 'Main Billing Counter',
        customer_name: customerName || 'Walk-in Guest',
        customer_phone: customerPhone || '',
        cart_snapshot: cartSnapshot || [],
        cart_total: Number(cartTotal || 0),
        payment_method: paymentMethod || '',
        reason: 'Live voice assistance from Web Customer Display',
      }),
    });
    const data = await res.json();
    if (!res.ok || !data?.call?.id) throw new Error(data?.message || 'Failed to start staff call');
    const call = data.call;
    this.callId = call.id;
    this.onCallUpdate(call);

    const sock = this._ensureSocket();
    sock.emit('sc:join_customer', { callId: call.id, counterKey: call.counterKey });
    sock.off('sc:call_accepted');
    sock.on('sc:call_accepted', async (acceptedCall) => {
      this.onCallUpdate(acceptedCall);
      this.onStatus('connecting');
      const pc = await this._createPeerConnection();
      const offer = await pc.createOffer({ offerToReceiveAudio: true, offerToReceiveVideo: false });
      await pc.setLocalDescription(offer);
      sock.emit('sc:webrtc_offer', { callId: call.id, sdp: offer, from: 'customer' });
    });
    sock.off('sc:webrtc_answer');
    sock.on('sc:webrtc_answer', async ({ sdp }) => {
      if (!this.pc || !sdp) return;
      await this.pc.setRemoteDescription(new RTCSessionDescription(sdp));
      for (const c of this.pendingIce) await this.pc.addIceCandidate(new RTCIceCandidate(c)).catch(() => {});
      this.pendingIce = [];
      this.onStatus('connected');
    });
    sock.off('sc:webrtc_ice');
    sock.on('sc:webrtc_ice', async ({ candidate, from }) => {
      if (!candidate || from === 'customer') return;
      if (!this.pc || !this.pc.remoteDescription) { this.pendingIce.push(candidate); return; }
      await this.pc.addIceCandidate(new RTCIceCandidate(candidate)).catch(() => {});
    });
    sock.off('sc:call_ended');
    sock.on('sc:call_ended', (endedCall) => {
      this.onCallUpdate(endedCall);
      this.onStatus('ended');
      this.cleanup();
    });
    return call;
  }

  async answerAsStaff({ token, callId }) {
    this.role = 'staff';
    this.callId = callId;
    this.onStatus('connecting');
    const origin = getSocketOrigin();

    const sock = this._ensureSocket();
    sock.emit('sc:join_staff', { token });
    sock.emit('sc:join_call', { callId });

    sock.off('sc:webrtc_offer');
    sock.on('sc:webrtc_offer', async ({ sdp }) => {
      if (!sdp) return;
      const pc = await this._createPeerConnection();
      await pc.setRemoteDescription(new RTCSessionDescription(sdp));
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      sock.emit('sc:webrtc_answer', { callId, sdp: answer, from: 'staff' });
      for (const c of this.pendingIce) {
        await pc.addIceCandidate(new RTCIceCandidate(c)).catch(() => {});
      }
      this.pendingIce = [];
      this.onStatus('connected');
    });

    sock.off('sc:webrtc_ice');
    sock.on('sc:webrtc_ice', async ({ candidate, from }) => {
      if (!candidate || from === 'staff') return;
      if (!this.pc || !this.pc.remoteDescription) {
        this.pendingIce.push(candidate);
        return;
      }
      await this.pc.addIceCandidate(new RTCIceCandidate(candidate)).catch(() => {});
    });

    sock.off('sc:call_ended');
    sock.on('sc:call_ended', (endedCall) => {
      this.onCallUpdate(endedCall);
      this.onStatus('ended');
      this.cleanup();
    });

    const res = await fetch(`${origin}/api/staff-calls/${encodeURIComponent(callId)}/accept`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data?.message || 'Could not accept call');
    this.onCallUpdate(data.call);
    return data.call;
  }

  pushLiveCart({ cartSnapshot, cartTotal, paymentMethod, activityLabel, eventType }) {
    if (!this.callId || !this.socket) return;
    this.socket.emit('sc:live_cart', { callId: this.callId, cartSnapshot, cartTotal, paymentMethod, activityLabel, eventType });
  }

  toggleMute() {
    this.muted = !this.muted;
    this.localStream?.getAudioTracks().forEach((t) => { t.enabled = !this.muted; });
    return this.muted;
  }

  async endCall(reason = 'ended') {
    const id = this.callId;
    if (id && this.socket) this.socket.emit('sc:end', { callId: id, reason });
    if (id) {
      fetch(`${getSocketOrigin()}/api/staff-calls/${encodeURIComponent(id)}/end`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ reason }),
      }).catch(() => {});
    }
    this.cleanup();
    this.onStatus('ended');
  }

  cleanup() {
    try { this.localStream?.getTracks().forEach((t) => t.stop()); } catch {}
    try { this.pc?.close(); } catch {}
    this.localStream = null;
    this.pc = null;
    this.pendingIce = [];
    this.callId = null;
  }
}

export function attachKioskCameraResponder(counterKey = 'main-counter') {
  const sock = io(`${getSocketOrigin()}/staff-calls`, {
    transports: ['websocket', 'polling'],
    reconnection: true,
  });
  const activePeers = new Map();

  sock.on('connect', () => {
    sock.emit('sc:join_customer', { counterKey });
  });

  sock.on('sc:cam_request', async ({ streamId } = {}) => {
    if (!streamId || activePeers.has(streamId)) return;
    let stream = null;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
      });
    } catch {
      return;
    }
    const pc = new RTCPeerConnection({ iceServers: DEFAULT_ICE_SERVERS });
    activePeers.set(streamId, { pc, stream });
    stream.getTracks().forEach((t) => pc.addTrack(t, stream));
    pc.onicecandidate = (ev) => {
      if (ev.candidate) {
        sock.emit('sc:cam_ice', {
          streamId,
          candidate: ev.candidate.toJSON ? ev.candidate.toJSON() : ev.candidate,
          from: 'customer',
        });
      }
    };
    const offer = await pc.createOffer({ offerToReceiveAudio: false, offerToReceiveVideo: false });
    await pc.setLocalDescription(offer);
    sock.emit('sc:cam_offer', { streamId, sdp: offer });
  });

  sock.on('sc:cam_answer', async ({ streamId, sdp } = {}) => {
    const entry = activePeers.get(streamId);
    if (!entry || !sdp) return;
    await entry.pc.setRemoteDescription(new RTCSessionDescription(sdp)).catch(() => {});
  });

  sock.on('sc:cam_ice', async ({ streamId, candidate, from } = {}) => {
    const entry = activePeers.get(streamId);
    if (!entry || !candidate || from === 'customer') return;
    await entry.pc.addIceCandidate(new RTCIceCandidate(candidate)).catch(() => {});
  });

  const stopStream = (streamId) => {
    const entry = activePeers.get(streamId);
    if (!entry) return;
    try { entry.stream?.getTracks().forEach((t) => t.stop()); } catch {}
    try { entry.pc?.close(); } catch {}
    activePeers.delete(streamId);
  };

  sock.on('sc:cam_stop', ({ streamId } = {}) => stopStream(streamId));

  return () => {
    for (const id of Array.from(activePeers.keys())) stopStream(id);
    try { sock.disconnect(); } catch {}
  };
}

export function startAdminCameraViewer({ token, counterKey, onRemoteStream, onStatus }) {
  const streamId = `cam_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const sock = io(`${getSocketOrigin()}/staff-calls`, {
    transports: ['websocket', 'polling'],
  });
  let pc = null;
  onStatus?.('connecting');

  sock.on('connect', () => {
    sock.emit('sc:join_staff', { token });
    setTimeout(() => {
      sock.emit('sc:cam_request', { counterKey, streamId });
    }, 300);
  });

  sock.on('sc:cam_offer', async ({ streamId: sid, sdp } = {}) => {
    if (sid !== streamId || !sdp) return;
    pc = new RTCPeerConnection({ iceServers: DEFAULT_ICE_SERVERS });
    pc.ontrack = (ev) => {
      const [stream] = ev.streams || [];
      if (stream) {
        onRemoteStream?.(stream);
        onStatus?.('live');
      }
    };
    pc.onicecandidate = (ev) => {
      if (ev.candidate) {
        sock.emit('sc:cam_ice', {
          streamId,
          candidate: ev.candidate.toJSON ? ev.candidate.toJSON() : ev.candidate,
          from: 'staff',
        });
      }
    };
    await pc.setRemoteDescription(new RTCSessionDescription(sdp));
    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);
    sock.emit('sc:cam_answer', { streamId, sdp: answer });
  });

  sock.on('sc:cam_ice', async ({ streamId: sid, candidate, from } = {}) => {
    if (sid !== streamId || !candidate || from === 'staff' || !pc) return;
    await pc.addIceCandidate(new RTCIceCandidate(candidate)).catch(() => {});
  });

  return () => {
    try { sock.emit('sc:cam_stop', { streamId }); } catch {}
    try { pc?.close(); } catch {}
    try { sock.disconnect(); } catch {}
  };
}

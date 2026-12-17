import { useState, useRef } from 'react';

export default function MicRecorder() {

  async function start() {
    const pc = new RTCPeerConnection({
      iceServers: [{ urls: "stun:stun.l.google.com:19302" }]
    });
    pc.onconnectionstatechange = () => $("status").textContent = pc.connectionState;
    pc.ontrack = e => $("remote").srcObject = e.streams[0] || new MediaStream([e.track]);

    // 1. Get the microphone
    const mic = await navigator.mediaDevices.getUserMedia({ audio: true });
    mic.getTracks().forEach(t => pc.addTrack(t, mic));

    // 2. Create the offer and wait for ICE candidates
    await pc.setLocalDescription(await pc.createOffer());
    await new Promise(resolve => {
      if (pc.iceGatheringState === "complete") return resolve();
      pc.addEventListener("icegatheringstatechange", () => {
        if (pc.iceGatheringState === "complete") resolve();
      });
    });

    // 3. Signaling over HTTP: send offer, receive answer
    const res = await fetch("/offer", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(pc.localDescription)
    });
    await pc.setRemoteDescription(await res.json());

  }

  // $("start").onclick = () => start().catch(e => {
  //   $("status").textContent = e.message;
  //   $("start").disabled = false;
  // });


  return (
    <div>

    </div>
  );
}

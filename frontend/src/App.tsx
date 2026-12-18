import { useState } from "react";

export function App() {
  let ws: any;
  let pc: any;
  let mic: any;
  const host = 8080
  const [status, setStatus] = useState<string>("")

  const send = (message: any) => ws.send(JSON.stringify(message));

  async function handleMessage(event: any) {

    console.log("received:", event.data);
    const msg = JSON.parse(event.data)

    if (msg.type == "peer-joined") {
      createPeer()
      await pc.setLocalDescription(await pc.createOffer());
      console.log(pc.localDescription)
      send(pc.localDescription);
    }

    else if (msg.type === "offer") {

      createPeer();
      await pc.setRemoteDescription(msg);
      await pc.setLocalDescription(await pc.createAnswer());
      console.log("sending")
      console.log(pc.localDescription)
      send(pc.localDescription);
      send({ type: "answer", sdp: pc.localDescription.sdp })

    }

    else if (msg.type === "answer") {

      console.log("answer received, state:", pc.signalingState);
      if (pc.signalingState !== "have-local-offer") return; // ignore extra answers
      await pc.setRemoteDescription(msg);

    }

    else if (msg.type === "candidate") {
      console.log("their candidate received");

      await pc.addIceCandidate(msg.candidate);
    }
    else if (msg.type === "tts-audio") {
      console.log("audio comming ")
      
      const bytes = Uint8Array.from(atob(msg.data), (c) => c.charCodeAt(0));
      const blob = new Blob([bytes], { type: "audio/wav" });
      new Audio(URL.createObjectURL(blob)).play();
    }
    else if (msg.type === "peer-left") {
      pc?.close();
      setStatus("Waiting for the other person")
    }
  }

  async function handleClick() {
    mic = await navigator.mediaDevices.getUserMedia({ audio: true });
    const protocol = location.protocol === "https:" ? "wss" : "ws";
    console.log("protocol", `${protocol}://localhost:${host}`)
    ws = new WebSocket(`${protocol}://localhost:${host}`);
    ws.onopen = () => (setStatus("Waiting for the other person"));
    ws.onclose = (e: any) => (setStatus(e.reason || "Disconnected"));
    ws.onmessage = (e: any) => handleMessage(e);
  }

  function createPeer() {
    pc = new RTCPeerConnection({
      iceServers: [{ urls: "stun:stun.l.google.com:19302" }],
    });

    // Send our audio
    mic.getTracks().forEach((track: any) => pc.addTrack(track, mic));

    // Play their audio
    pc.ontrack = (e: any) => {
      const audio = new Audio();
      audio.srcObject = new MediaStream([e.track]);
      audio.play();
    };

    // Share each network address as soon as it is found
    pc.onicecandidate = (e: any) => {
      if (e.candidate) send({ type: "candidate", candidate: e.candidate });
    };

    pc.onconnectionstatechange = () => {
      setStatus(pc.connectionState)
      if (pc.connectionState === "failed") {
        setStatus("Connection failed. Please rejoin.")
        pc.close();
      }
    };

  }

  return (
    <div>
      STATUS: {status} <br />
      <button
        onClick={() => handleClick()}
      >button</button>
    </div>
  );
}

export default App;
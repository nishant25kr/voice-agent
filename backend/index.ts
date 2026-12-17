import express from 'express'
import { WebSocket as WsWebSocket, WebSocketServer } from "ws"

import { RTCPeerConnection } from "werift"



let pc: any
let Status: string;

const app = express()
const server = app.listen(8080, () => {
    console.log("hello from server")
})

const wss = new WebSocketServer({ server })
let sender: WsWebSocket;

wss.on("connection", (ws) => {
    sender = ws
    console.log("connected")

    ws.send(JSON.stringify({ type: "peer-joined" }));

    let queue = Promise.resolve();

    ws.on('message', (data) => {
        queue = queue.then(() => handleMessage(data));
    });

    ws.on("close", () => {
        pc?.close();
        pc = undefined;
        console.log("disconnected");
    });

})


function createPeer() {
    pc = new RTCPeerConnection({
        iceServers: [{ urls: "stun:stun.l.google.com:19302" }],
    });

    pc.ontrack = (e: any) => {
        console.log("got audio track");
        e.transceiver.sender.replaceTrack(e.track);
        e.transceiver.direction = "sendrecv";
    };



    pc.onRemoteTransceiverAdded.subscribe((transceiver: any) => {
        transceiver.onTrack.subscribe((track: any) => {
            transceiver.sender.replaceTrack(track); // echo
        });
        transceiver.setDirection("sendrecv");
    });

    pc.connectionStateChange.subscribe((state: string) => console.log("state:", state));
}

async function handleMessage(event: any) {
    try {
        const msg = JSON.parse(event);
        console.log("received:", msg.type);

        if (msg.type === "offer") {
            createPeer();
            await pc.setRemoteDescription(msg);
            await pc.setLocalDescription(await pc.createAnswer());

            if (pc.iceGatheringState !== "complete") {
                await new Promise<void>((resolve) => {
                    pc.onicegatheringstatechange = () => {
                        if (pc.iceGatheringState === "complete") resolve();
                    };
                    setTimeout(resolve, 3000);
                });
            }

            sender.send(JSON.stringify({ type: "answer", sdp: pc.localDescription.sdp }));
        } else if (msg.type === "answer") {
            if (!pc) throw new Error("Received an answer before creating a peer connection");
            await pc.setRemoteDescription(msg);
        } else if (msg.type === "candidate") {
            if (!pc) throw new Error("Received a candidate before creating a peer connection");
            console.log("recieved candidate")
            console.log("their candidate received");

            await pc.addIceCandidate(msg.candidate);
        } else if (msg.type === "peer-left") {
            pc?.close();
            pc = undefined;
            Status = "Waiting for the other person";
        }
    } catch (error) {
        console.error("Failed to handle signaling message:", error);
    }
}
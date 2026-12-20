import { GoogleGenAI } from "@google/genai";
import OpusScript from "opusscript";
import { OpusPacketizer, type MediaStreamTrack } from "werift";

const apiKey = process.env.GEMINI_API_KEY;
if (!apiKey) throw new Error("GEMINI_API_KEY environment variable is required");

// Create the client once, not on every call.
const ai = new GoogleGenAI({ apiKey, httpOptions: { apiVersion: "v1beta" } });

const SAMPLE_RATE = 24000;
const FRAME_SAMPLES = 480;                 // 20 ms at 24 kHz
const FRAME_BYTES = FRAME_SAMPLES * 2;     // 16-bit mono
const FRAME_MS = 20;
const RTP_STEP = 960;                      // 20 ms at the 48 kHz Opus RTP clock
const LEAD_MS = 60;                        // send slightly ahead to give the jitter buffer a cushion

// Per-track state, so the RTP timeline and encoder survive across sentences.
interface TrackState {
    encoder: OpusScript;
    packetizer: OpusPacketizer;
    rtpTimestamp: number;
    nextTime: number; // wall-clock time (ms) when the next frame is due
}

const states = new WeakMap<MediaStreamTrack<"audio">, TrackState>();

function getState(track: MediaStreamTrack<"audio">): TrackState {
    let state = states.get(track);
    if (!state) {
        state = {
            encoder: new OpusScript(SAMPLE_RATE, 1, OpusScript.Application.VOIP),
            packetizer: new OpusPacketizer(),
            rtpTimestamp: Math.floor(Math.random() * 2 ** 32),
            nextTime: performance.now(),
        };
        states.set(track, state);
    }
    return state;
}

// Call when the connection closes to free the encoder.
export function closeTts(track: MediaStreamTrack<"audio">) {
    const state = states.get(track);
    if (state) {
        state.encoder.delete();
        states.delete(track);
    }
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export async function tts(
    input: string,
    getTtsTrack: () => MediaStreamTrack<"audio">,
    // signal?: AbortSignal
) {
    const track = getTtsTrack();
    const state = getState(track);

    // If there was silence since the last sentence, move the RTP timestamp
    // forward by the gap so the timeline matches real time.
    const now = performance.now();
    if (now > state.nextTime + FRAME_MS * 3) {
        const gapMs = now - state.nextTime;
        state.rtpTimestamp = (state.rtpTimestamp + Math.round(gapMs * 48)) >>> 0;
        state.nextTime = now;
    }

    // Send one frame, paced to real time. Returns false if interrupted.
    const sendFrame = async (pcm: Buffer): Promise<boolean> => {
        const wait = state.nextTime - performance.now() - LEAD_MS;
        if (wait > 0) await sleep(wait);
        // if (signal?.aborted) return false;

        const opus = state.encoder.encode(pcm, FRAME_SAMPLES);
        const packets = state.packetizer.packetize(opus, state.rtpTimestamp);
        for (const packet of packets) track.writeRtp(packet);

        state.rtpTimestamp = (state.rtpTimestamp + RTP_STEP) >>> 0;
        state.nextTime += FRAME_MS;
        return true;
    };

    const stream = await ai.interactions.create({
        model: "gemini-3.8-flash-tts",
        input: [{
            type: "user_input",
            content: [{
                type: "text",
                text: input,
                annotations: [{ type: "speech_metadata", style: "cheerful and friendly" }],
            }],
        }],
        response_format: { type: "audio", mime_type: "audio/l16", sample_rate: SAMPLE_RATE },
        generation_config: { speech_config: [{ voice: "Kore" }] },
        stream: true,
    } as any) as unknown as AsyncIterable<any>;

    let pending = Buffer.alloc(0);

    for await (const event of stream) {
        // if (signal?.aborted) return;
        if (event.event_type !== "step.delta") continue;

        const delta = event.delta;
        if (delta?.type !== "audio" || !delta.data) continue;

        pending = Buffer.concat([pending, Buffer.from(delta.data, "base64")]);

        while (pending.length >= FRAME_BYTES) {
            const ok = await sendFrame(pending.subarray(0, FRAME_BYTES));
            if (!ok) return;
            pending = pending.subarray(FRAME_BYTES);
        }
    }

    // Pad and send the last partial frame.
    if (pending.length > 0) {
        const last = Buffer.alloc(FRAME_BYTES);
        pending.copy(last);
        await sendFrame(last);
    }
}
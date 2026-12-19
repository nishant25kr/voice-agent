import { GoogleGenAI } from "@google/genai";
import OpusScript from "opusscript";
import { OpusPacketizer, type MediaStreamTrack } from "werift";

const apiKey = process.env.GEMINI_API_KEY;
if (!apiKey) {
    throw new Error("GEMINI_API_KEY environment variable is required");
}

export async function tts(
    input: string,
    getTtsTrack: () => MediaStreamTrack<"audio">
) {
    const ai = new GoogleGenAI({
        apiKey,
        httpOptions: { apiVersion: "v1beta" }
    });

    const stream = await ai.interactions.create({
        model: 'gemini-3.8-flash-tts',
        input: [{
            type: 'user_input',
            content: [{
                type: 'text',
                text: input,
                annotations: [{
                    type: 'speech_metadata',
                    style: 'cheerful and friendly',
                }],
            }],
        }],
        response_format: {
            type: 'audio',
            mime_type: 'audio/l16',
            sample_rate: 24000,
        },
        generation_config: {
            speech_config: [
                { voice: 'Kore' },
            ],
        },
        stream: true,

    });

    const opusEncoder = new OpusScript(24000, 1, OpusScript.Application.VOIP);
    const opusPacketizer = new OpusPacketizer();
    const frameSize = 480;
    const frameBytes = frameSize * 2;
    const timestampStep = 960;
    let rtpTimestamp = Math.floor(Math.random() * 2 ** 32);
    const outgoingTrack = getTtsTrack();
    let pendingPcm = Buffer.alloc(0);

    const writePcmFrame = (pcmFrame: Buffer) => {
        const opus = opusEncoder.encode(pcmFrame, frameSize);
        const packets = opusPacketizer.packetize(opus, rtpTimestamp);

        for (const packet of packets) {
            outgoingTrack.writeRtp(packet);
        }

        rtpTimestamp = (rtpTimestamp + timestampStep) >>> 0;
    };

    try {
        for await (const event of stream) {
            if (event.event_type !== "step.delta" || event.delta.type !== "audio" || !event.delta.data) {
                continue;
            }

            pendingPcm = Buffer.concat([pendingPcm, Buffer.from(event.delta.data, "base64")]);

            while (pendingPcm.length >= frameBytes) {
                writePcmFrame(pendingPcm.subarray(0, frameBytes));
                pendingPcm = pendingPcm.subarray(frameBytes);
            }
        }

        if (pendingPcm.length > 0) {
            const finalFrame = Buffer.alloc(frameBytes);
            pendingPcm.copy(finalFrame);
            writePcmFrame(finalFrame);
        }
    } finally {
        opusEncoder.delete();
    }
}

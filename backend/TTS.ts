import { GoogleGenAI } from "@google/genai";
import fs from "fs"
import { sender } from ".";

const apiKey = process.env.GEMINI_API_KEY;
if (!apiKey) {
    throw new Error("GEMINI_API_KEY environment variable is required");
}

export async function tts(input: string) {

    const ai = new GoogleGenAI({
        apiKey,
        httpOptions: { apiVersion: "v1beta" }
    });

    const interaction = await ai.interactions.create({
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
        response_format: { type: 'audio' },
        generation_config: {
            speech_config: [
                { voice: 'Kore' },
            ],
        },
    });

    if (interaction.output_audio?.data) {
        const audioBuffer = Buffer.from(interaction.output_audio.data, 'base64');
        //   fs.writeFileSync('out.wav', audioBuffer);
        sender.send(JSON.stringify({
            type: "tts-audio",
            data: audioBuffer.toString("base64"),
        }));
    }
}

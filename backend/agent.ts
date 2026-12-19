import { GoogleGenAI } from "@google/genai";
import { tts } from "./TTS";
import type { MediaStreamTrack } from "werift";

const apiKey = process.env.GEMINI_API_KEY;
if (!apiKey) {
    throw new Error("GEMINI_API_KEY environment variable is required");
}


export async function voice_model(
    text: string,
    getTtsTrack: () => MediaStreamTrack<"audio">
) {

    const ai = new GoogleGenAI({
        apiKey,
        httpOptions: { apiVersion: "v1beta" }
    });


    const stream = await ai.interactions.create({
        model: "gemini-3.5-flash",
        input: text,
        stream: true,

    });

    let responseText = "";

    for await (const event of stream) {
        if (event.event_type === "step.delta") {
            if (event.delta.type === "text") {
                responseText += event.delta.text ?? "";
            }
        }
    }

    if (responseText) {
        console.log(responseText);
        await tts(responseText, getTtsTrack);
    }
}

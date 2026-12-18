import { GoogleGenAI } from "@google/genai";
import { tts } from "./TTS";

const apiKey = process.env.GEMINI_API_KEY;
if (!apiKey) {
    throw new Error("GEMINI_API_KEY environment variable is required");
}


export async function voice_model(text: string) {

    const ai = new GoogleGenAI({
        apiKey,
        httpOptions: { apiVersion: "v1beta" }
    });


    const output = await ai.interactions.create({
        model: "gemini-3.5-flash",
        input: text
    });

    console.log(output.output_text)

    tts(output.output_text!)

}

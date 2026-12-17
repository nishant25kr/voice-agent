import { GoogleGenAI } from "@google/genai";
import { fileURLToPath } from "node:url";

const apiKey = process.env.GEMINI_API_KEY;
if (!apiKey) {
    throw new Error("GEMINI_API_KEY environment variable is required");
}

const ai = new GoogleGenAI({
    apiKey,
    httpOptions: { apiVersion: "v1beta" }
});

const dirPath = fileURLToPath(new URL("./Agent-sample.m4a", import.meta.url))

const audioFile = await ai.files.upload({
    file: dirPath,
    config: { mimeType: "audio/m4a" },
});
console.log(audioFile)

const response = await ai.interactions.create({
    model: "gemini-transcribe-1",
    input: [
        {
            type: "audio",
            uri: audioFile.uri,
            mime_type: audioFile.mimeType,
        },
    ],
});

console.log(response.output_text)


const textresponse = await ai.interactions.create({
    model: "gemini-3.5-flash",
    input: response.output_text
});


console.log(textresponse.output_text)


const interaction = await ai.interactions.create({
    model: 'gemini-3.8-flash-tts',
    input: [{
        type: 'user_input',
        content: [{
            type: 'text',
            text: 'Have a wonderful day!',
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
}






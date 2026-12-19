import { GoogleGenAI, Modality } from '@google/genai';
import { voice_model } from './agent';
import type { MediaStreamTrack } from 'werift';

const apiKey = process.env.GEMINI_API_KEY;

const ai = new GoogleGenAI({ httpOptions: { apiVersion: "v1beta" } });
const model = 'gemini-transcribe-live-1';

const config = {
    responseModalities: [Modality.TEXT],
    inputAudioTranscription: {
        languageCodes: [], // Automatic language detection
    },
};


export async function connectGemini(
    getTtsTrack: () => MediaStreamTrack<"audio">
) {
    const session = await ai.live.connect({
        model: model,

        config: config,

        callbacks: {
            onopen: () => console.log("Gemini connected"),

            onmessage: async (message) => {
                const content = message.serverContent;
                if (content?.interimInputTranscription) {
                    // Update live subtitle preview on screen
                    console.log(content.interimInputTranscription.text);
                }
                if (content?.inputTranscription) {
                    // console.log('Transcript:', content.inputTranscription.text);
                    await voice_model(content.inputTranscription.text!, getTtsTrack)
                }
            },

            onerror: (e) => console.error(e),
            onclose: (e) => console.log(e.reason),
        },
    });

    return session;
}

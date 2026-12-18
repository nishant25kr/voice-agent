import { GoogleGenAI, Modality } from '@google/genai';
import { voice_model } from './agent';

const apiKey = process.env.GEMINI_API_KEY;

const ai = new GoogleGenAI({
    apiKey,
    httpOptions: { apiVersion: "v1beta" }
});

export async function connectGemini() {
    const session = await ai.live.connect({
        model: "gemini-transcribe-live-1",

        config: {
            responseModalities: [Modality.TEXT],
            inputAudioTranscription: {
                languageCodes: [],
            },
        },

        callbacks: {
            onopen: () => console.log("Gemini connected"),

            onmessage: async(message) => {
                const transcription = message.serverContent?.inputTranscription;

                if (transcription) {
                    console.log("Transcript:", transcription.text);
                    await voice_model(transcription.text!)
                    
                }
            },

            onerror: (e) => console.error(e),
            onclose: (e) => console.log(e.reason),
        },
    });

    return session;
}

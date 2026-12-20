import { GoogleGenAI, Modality } from "@google/genai";
import type { MediaStreamTrack } from "werift";
import { VoiceAgent } from "./agent";

const ai = new GoogleGenAI({ httpOptions: { apiVersion: "v1beta" } });

const MODEL = "gemini-transcribe-live-1";

const LANGUAGE = process.env.STT_LANGUAGE;

const CUSTOM_VOCABULARY: string[] = ["Gemini", "Kubernetes", "BigQuery"];

const config: any = {
    responseModalities: [Modality.TEXT],
    inputAudioTranscription: {
        languageCodes: LANGUAGE ? [LANGUAGE] : [], 
        // customVocabulary: CUSTOM_VOCABULARY,
    },
};

const CHUNK_BYTES = 16000 * 2 * 0.1; 
const MIN_INTERIM_CHARS = 3; 

interface SttOptions {
    onInterim?: (text: string) => void; 
    onFinal?: (text: string) => void;
}

export class SttSession {
    readonly agent: VoiceAgent;
    private session?: any;
    private closed = false;
    private retries = 0;
    private pcmBuffer: Buffer = Buffer.alloc(0);

    constructor(
        getTtsTrack: () => MediaStreamTrack<"audio">,
        private opts: SttOptions = {}
    ) {
        this.agent = new VoiceAgent(getTtsTrack);
    }

    async connect() {
        if (this.closed) return;
        try {
            this.session = await ai.live.connect({
                model: MODEL,
                config,
                callbacks: {
                    onopen: () => {
                        this.retries = 0;
                        console.log("STT connected");
                    },
                    onmessage: (message: any) => this.handleMessage(message),
                    onerror: (e: any) => console.error("STT error:", e),
                    onclose: (e: any) => {
                        console.log("STT closed:", e?.reason);
                        this.session = undefined;
                        this.scheduleReconnect();
                    },
                },
            });
        } catch (err) {
            console.error("STT connect failed:", err);
            this.scheduleReconnect();
        }
    }

    private scheduleReconnect() {
        if (this.closed) return;
        const delay = Math.min(1000 * 2 ** this.retries, 10000);
        this.retries++;
        setTimeout(() => this.connect(), delay);
    }

    private handleMessage(message: any) {
        const content = message.serverContent;
        if (!content) return;

        const interim = content.interimInputTranscription?.text?.trim();
        if (interim) {
            this.opts.onInterim?.(interim);
            if (interim.length >= MIN_INTERIM_CHARS) this.agent.interrupt();
        }

        const final = content.inputTranscription?.text?.trim();
        if (final) {
            console.log("[final]", final);
            this.opts.onFinal?.(final);
            this.agent.respond(final); 
        }
    }

    sendAudio(pcm: Buffer) {
        this.pcmBuffer = Buffer.concat([this.pcmBuffer, pcm]);

        while (this.pcmBuffer.length >= CHUNK_BYTES) {
            const chunk = this.pcmBuffer.subarray(0, CHUNK_BYTES);
            this.pcmBuffer = this.pcmBuffer.subarray(CHUNK_BYTES);

            if (!this.session) continue; 

            try {
                this.session.sendRealtimeInput({
                    audio: {
                        data: chunk.toString("base64"),
                        mimeType: "audio/pcm;rate=16000",
                    },
                });
            } catch (err) {
                console.error("STT send failed:", err);
            }
        }
    }

    close() {
        this.closed = true;
        this.agent.interrupt();
        try {
            this.session?.sendRealtimeInput({ audioStreamEnd: true });
            this.session?.close();
        } catch { }
        this.session = undefined;
    }
}
import { GoogleGenAI } from "@google/genai";
import type { MediaStreamTrack } from "werift";
import { tts } from "./TTS";

const apiKey = process.env.GEMINI_API_KEY;
if (!apiKey) throw new Error("GEMINI_API_KEY environment variable is required");

// Create the client once, not on every call.
const ai = new GoogleGenAI({ apiKey, httpOptions: { apiVersion: "v1beta" } });

const MODEL = "gemini-3.5-flash";
const MAX_TURNS = 10; // keep the last N exchanges only

const SYSTEM_PROMPT = `You are a friendly voice assistant. Your replies are spoken aloud.
- Answer in one to three short sentences unless the user asks for detail.
- Use plain spoken language. No markdown, bullet points, emojis or lists.
- Write numbers and symbols the way you would say them.
- If you did not understand, ask the user to repeat in one short sentence.`;

type Turn = { role: "user" | "model"; parts: { text: string }[] };

// Split streamed text into complete sentences; return the unfinished rest.
function splitSentences(buf: string) {
    const out: string[] = [];
    let start = 0;
    const re = /[.!?।]["')\]]*\s+/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(buf))) {
        const end = m.index + m[0].length;
        const sentence = buf.slice(start, end).trim();
        if (sentence.length >= 12) { // avoid tiny TTS calls like "Ok."
            out.push(sentence);
            start = end;
        }
    }
    return { sentences: out, rest: buf.slice(start) };
}

// One VoiceAgent per user connection.
export class VoiceAgent {
    private history: Turn[] = [];
    private current?: AbortController;
    private chain: Promise<void> = Promise.resolve();

    constructor(private getTtsTrack: () => MediaStreamTrack<"audio">) { }

    // Call when the user starts talking over the agent (barge-in).
    interrupt() {
        this.current?.abort();
    }

    // Call with each FINAL transcript. Newer input cancels older replies,
    // and replies never overlap.
    respond(text: string): Promise<void> {
        this.interrupt();
        const controller = new AbortController();
        this.current = controller;
        this.chain = this.chain
            .then(() => this.run(text, controller))
            .catch((err) => console.error("VoiceAgent error:", err));
        return this.chain;
    }

    private async run(text: string, controller: AbortController) {
        // const { signal } = controller;
        // if (signal.aborted) return;

        const contents: Turn[] = [
            ...this.history,
            { role: "user", parts: [{ text }] },
        ];

        let reply = "";
        let buffer = "";

        // Speak sentences in order while the LLM keeps generating.
        let speaking: Promise<void> = Promise.resolve();
        const enqueue = (sentence: string) => {
            speaking = speaking.then(async () => {
                // if (signal.aborted) return;
                tts(sentence, this.getTtsTrack);
            });
        };

        try {
            const stream = await ai.models.generateContentStream({
                model: MODEL,
                contents,
                config: {
                    systemInstruction: SYSTEM_PROMPT,
                    temperature: 0.7,
                    maxOutputTokens: 300, // short spoken answers
                    // abortSignal: signal,
                },
            });

            for await (const chunk of stream) {
                // if (signal.aborted) break;
                const piece = chunk.text ?? "";
                reply += piece;
                buffer += piece;

                const { sentences, rest } = splitSentences(buffer);
                buffer = rest;
                sentences.forEach(enqueue);
            }

            if (buffer.trim()) enqueue(buffer.trim());
            await speaking;
        } catch (err) {
            // if (!signal.aborted) {
            //     console.error("LLM error:", err);
            //     enqueue("Sorry, something went wrong. Can you say that again?");
            //     await speaking;
            // }
        } finally {
            // Remember the turn (even a partial one) so context carries over.
            if (reply.trim()) {
                this.history.push(
                    { role: "user", parts: [{ text }] },
                    { role: "model", parts: [{ text: reply.trim() }] },
                );
                this.history = this.history.slice(-MAX_TURNS * 2);
            }
        }
    }
}
import { createJevProvider } from "gridcue/server";
import { createLayaClient } from "./laya-client";

/** The pilot's provider: today's Jev provider on a local `laya-serve`, with the default fan-out questions (spec 5.3). */
export const layaProvider = (options: { baseUrl: string; apiKey: string; model: string; trim?: boolean; fetch?: typeof fetch }) =>
  createJevProvider({
    client: createLayaClient({
      baseUrl: options.baseUrl,
      apiKey: options.apiKey,
      ...(options.trim !== undefined ? { trim: options.trim } : {}),
      ...(options.fetch ? { fetch: options.fetch } : {}),
    }),
    model: options.model,
  });

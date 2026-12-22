/* eslint-disable @typescript-eslint/no-explicit-any */
import { external, env, Fault } from "./services.server";
import type { Kind } from "./catalog";

type Price = { input: number; output: number; kinds: Kind[]; imageFee?: number };
const prices: Record<string, Price> = {
  "gpt-4.1": { input: 2, output: 8, kinds: ["text", "vision", "web", "market", "document"] },
  "gpt-4.1-mini": { input: 0.4, output: 1.6, kinds: ["text", "vision", "web", "market", "document"] },
  "gpt-4.1-nano": { input: 0.1, output: 0.4, kinds: ["text", "vision", "document"] },
  "gpt-4o": { input: 2.5, output: 10, kinds: ["text", "vision", "web", "market", "document"] },
  "gpt-4o-mini": { input: 0.15, output: 0.6, kinds: ["text", "vision", "market", "document"] },
  "o4-mini": { input: 1.1, output: 4.4, kinds: ["reason", "text", "vision", "document"] },
  o3: { input: 2, output: 8, kinds: ["reason", "text", "vision", "document"] },
  "gpt-image-1": { input: 5, output: 40, kinds: ["image"], imageFee: 0.08 },
};
const snapshots: Record<string, string> = {
  "gpt-4.1-2025-04-14": "gpt-4.1",
  "gpt-4.1-mini-2025-04-14": "gpt-4.1-mini",
  "gpt-4.1-nano-2025-04-14": "gpt-4.1-nano",
  "gpt-4o-2024-08-06": "gpt-4o",
  "gpt-4o-2024-11-20": "gpt-4o",
  "gpt-4o-mini-2024-07-18": "gpt-4o-mini",
  "o4-mini-2025-04-16": "o4-mini",
  "o3-2025-04-16": "o3",
};
const own = (record: object, key: string) => Object.prototype.hasOwnProperty.call(record, key);
const tariff = (model: string): Price | undefined => {
  const name = own(snapshots, model) ? snapshots[model]! : model;
  return own(prices, name) ? prices[name] : undefined;
};
export const supports = (model: string, kind: Kind) => !!tariff(model)?.kinds.includes(kind);
export const nativeKind = (model: string): Kind | undefined => tariff(model)?.kinds[0];
const searchFee = 0.02;

export function reserveCost(model: string, kind: Kind, bytes: number, images: number, maxOutput: number) {
  const price = tariff(model);
  if (!price || !supports(model, kind)) throw new Fault("unknown_pricing", 503);
  const input = bytes + 4096 + (kind === "web" ? 32_768 : 0) + images * 12_000;
  const total =
    (input * price.input + maxOutput * price.output) / 1_000_000 + (kind === "web" ? searchFee : 0) + (price.imageFee ?? 0);
  return Math.ceil(total * 1.25 * 1_000_000) / 1_000_000;
}
export function actualCost(model: string, _kind: Kind, usage: Record<string, number> | undefined, searches: number) {
  const price = tariff(model);
  const input = usage?.["input_tokens"];
  const output = usage?.["output_tokens"];
  if (!price || input === undefined || output === undefined || !Number.isFinite(input) || !Number.isFinite(output)) return null;
  return (input * price.input + output * price.output) / 1_000_000 + searches * searchFee;
}
export type Turn = { role: "user" | "assistant"; content: unknown };
export interface Provider {
  discover(): Promise<string[]>;
  responses(args: { model: string; kind: Kind; instructions: string; input: Turn[]; maxOutput: number; signal: AbortSignal }): Promise<Response>;
  image(model: string, prompt: string, signal: AbortSignal): Promise<{ b64: string; usage?: Record<string, number> }>;
}
const openaiFetch = (path: string, options: RequestInit = {}, timeout?: number) =>
  external(
    "https://api.openai.com/v1/" + path,
    { ...options, headers: { Authorization: "Bearer " + env("OPENAI_API_KEY"), "Content-Type": "application/json" } },
    timeout,
  );
// Holds only a finished list, never a pending call, so requests cannot wait on each other.
let catalog: { expires: number; models: string[] } | undefined;
export const openai: Provider = {
  async discover() {
    if (!env("OPENAI_API_KEY")) return [];
    if (catalog && catalog.expires > Date.now()) return catalog.models;
    const { data } = (await (await openaiFetch("models")).json()) as any;
    if (!Array.isArray(data)) throw new Fault("provider_unavailable", 503);
    const models = data
      .map((row: any) => row.id)
      .filter((id: unknown): id is string => typeof id === "string" && !!nativeKind(id))
      .sort((a: string, b: string) => a.localeCompare(b));
    catalog = { models, expires: Date.now() + 300_000 };
    return models;
  },
  responses({ model, kind, instructions, input, maxOutput, signal }) {
    return openaiFetch(
      "responses",
      {
        method: "POST",
        signal,
        body: JSON.stringify({
          model,
          instructions,
          input,
          max_output_tokens: maxOutput,
          stream: true,
          store: false,
          ...(kind === "web"
            ? { tools: [{ type: "web_search", search_context_size: "low" }], max_tool_calls: 1, tool_choice: "required" }
            : {}),
          ...(/^(o3|o4)/.test(model) ? { reasoning: { effort: "low" } } : {}),
        }),
      },
      95_000,
    );
  },
  async image(model, prompt, signal) {
    const { data, usage } = (await (
      await openaiFetch(
        "images/generations",
        { method: "POST", signal, body: JSON.stringify({ model, prompt, n: 1, quality: "low", size: "1024x1024", output_format: "webp" }) },
        95_000,
      )
    ).json()) as any;
    const b64 = data?.[0]?.b64_json;
    if (!b64 || b64.length > 14_000_000) throw new Fault("image_unavailable", 503);
    return usage ? { b64, usage } : { b64 };
  },
};

import { supabase } from "@/integrations/supabase/client";

export type Chat = { id: string; title: string; updated_at: string };
export type Citation = { url: string; title: string };
export type Message = {
  id: string;
  role: "user" | "assistant";
  content: string;
  mode?: string | null | undefined;
  model?: string | null | undefined;
  citations?: Citation[] | null | undefined;
  imageUrl?: string | undefined;
  image_path?: string | null | undefined;
};
export type Attachment = { name: string; content: string; kind: "text" | "image" };
export type AuthMode = "none" | "guest" | "admin";

let creating: Promise<string> | undefined;
/** Returns the visitor's session token; guests get a private session on first use so their chats stay in this browser. */
async function token(allowGuest: boolean) {
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (session) return session.access_token;
  if (!allowGuest) throw new Error("session_required");
  creating ??= supabase.auth
    .signInAnonymously()
    .then(({ data, error }) => {
      if (error || !data.session) throw new Error("session_required");
      return data.session.access_token;
    })
    .finally(() => {
      creating = undefined;
    });
  return creating;
}

export async function request(path: string, data?: unknown, auth: AuthMode = "none", signal?: AbortSignal) {
  const headers: Record<string, string> = {};
  if (auth !== "none") headers["Authorization"] = "Bearer " + (await token(auth === "guest"));
  if (data !== undefined) headers["Content-Type"] = "application/json";
  const init: RequestInit = { method: data === undefined ? "GET" : "POST", headers };
  if (data !== undefined) init.body = JSON.stringify(data);
  if (signal) init.signal = signal;
  let response: Response;
  try {
    response = await fetch("/api/hydra/" + path, init);
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new Error("backend_unavailable");
  }
  if (!response.ok) {
    const body = (await response.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error || "backend_unavailable");
  }
  return response;
}
export async function api<T>(path: string, data?: unknown, auth: AuthMode = "none"): Promise<T> {
  return (await request(path, data, auth)).json() as Promise<T>;
}
export async function listChats(): Promise<Chat[]> {
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session) return [];
  const { data, error } = await supabase.from("chats").select("id,title,updated_at").order("updated_at", { ascending: false }).limit(150);
  if (error) throw new Error("history_unavailable");
  return data ?? [];
}
export async function openChat(id: string): Promise<Message[]> {
  const { data, error } = await supabase
    .from("messages")
    .select("id,role,content,mode,model,citations,image_path")
    .eq("chat_id", id)
    .order("created_at", { ascending: false })
    .limit(250);
  if (error) throw new Error("history_unavailable");
  const rows = ((data ?? []) as unknown as Message[]).reverse();
  return Promise.all(
    rows.map(async (row) => {
      if (!row.image_path) return row;
      const image = await supabase.storage.from("hydra-images").createSignedUrl(row.image_path, 300);
      return { ...row, imageUrl: image.data?.signedUrl };
    }),
  );
}
/** Deletes a conversation on the server, which also removes its generated images. */
export async function deleteChat(id: string) {
  await api("delete-chat", { id }, "guest");
}
export const friendly: Record<string, string> = {
  backend_inactive: "This workspace is waiting for its server connection.",
  mode_inactive: "This model is unavailable. Check the model selector.",
  backend_unavailable: "The server is temporarily unavailable. Try again shortly.",
  provider_unavailable: "HYDRA is temporarily unavailable. Please try again shortly.",
  provider_busy: "The provider is busy. Try again in a moment.",
  session_required: "A secure session could not be established.",
  admin_required: "This account does not have administrator access.",
  paused: "Generation is temporarily paused.",
  wallet_required: "Connect and verify a Solana wallet to continue.",
  holdings_required: "Your verified HYDRA holdings are below the current minimum.",
  budget_exhausted: "The generation budget has been reached. Try again when the spending window rolls over.",
  rate_limit: "Your hourly request limit has been reached.",
  cooldown: "Wait a few seconds before sending another request.",
  concurrency_limit: "There are too many active requests. Try again shortly.",
  capacity_limit: "The hourly limit for this capability has been reached.",
  cancelled: "Generation stopped.",
  invalid_input: "Check your prompt and try again.",
  settings_changed: "Access settings changed. Please try again.",
  turnstile_required: "Complete the security check, then try again.",
  vision_required: "Select HYDRA Vision to analyze image attachments.",
  price_unavailable: "A fresh verified token price is unavailable.",
  mint_unconfigured: "The HYDRA token mint is awaiting configuration.",
  holder_verification_inactive: "Holder verification is waiting for its Solana and pricing configuration.",
  holder_check_pending: "Wallet holdings are being checked. Try again shortly.",
  helius_unavailable: "The Solana RPC is temporarily unavailable.",
  helius_inactive: "The Solana RPC integration is awaiting configuration.",
  input_too_large: "This prompt or its attachments exceed the input limit.",
  invalid_attachment: "This attachment is unsupported or too large.",
  invalid_settings: "Check the settings values and model routes.",
  invalid_expense: "Check the expense details. The reference must be new and the date cannot be in the future.",
  invalid_deployment: "Check the deployment details and the evidence link.",
  history_unavailable: "Conversation history could not be loaded.",
  stream_interrupted: "The response stream ended early. You can retry.",
  output_limit: "The response reached the configured output limit.",
  persistence_failed: "The response was received, but the server could not save it.",
  challenge_expired: "The wallet challenge expired. Connect again.",
  invalid_signature: "The wallet could not verify the signature.",
  regenerate_unavailable: "This response cannot be regenerated.",
};
export const describe = (error: unknown) =>
  friendly[error instanceof Error ? error.message : String(error)] || "Something went wrong. Please try again.";

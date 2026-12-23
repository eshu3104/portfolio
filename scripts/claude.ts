// Structured requests to Claude, shared by the résumé scripts.
import Anthropic from "@anthropic-ai/sdk";
import { jsonSchemaOutputFormat } from "@anthropic-ai/sdk/helpers/json-schema";

// Structured-output schema. Every key is required (absent → null) and objects
// set additionalProperties: false — optional keys blow up the compiled grammar.
export const str      = { type: "string" } as const;
export const strs     = { type: "array", items: str } as const;
export const nullable = { type: ["string", "null"] } as const;
export const nullStrs = { type: ["array", "null"], items: str } as const;

export const obj = <P extends Record<string, object>>(properties: P) => ({
  type: "object",
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
} as const);

export const list = <T extends object>(items: T) => ({ type: "array", items } as const);

// `schema` describes T: these schemas are built at run time, so TypeScript can't work T out
export async function ask<T>(model: string, schema: { type: "object" }, prompt: string): Promise<T> {
  const anthropic = new Anthropic();
  // The résumé JSON can exceed 8K output tokens, so give plenty of headroom
  // and stream — large max_tokens on a non-streaming request risks an HTTP
  // timeout (the SDK guards against this).
  const message = await anthropic.messages.stream({
    model,
    max_tokens: 32000,
    output_config: { format: jsonSchemaOutputFormat(schema) },
    messages: [{ role: "user", content: prompt }],
  }).finalMessage();

  // Any other stop reason (cut off, refused) means the output may not match the schema
  if (message.stop_reason !== "end_turn" || !message.parsed_output) {
    throw new Error(`Claude returned no usable output (stop_reason: ${message.stop_reason}).`);
  }
  return message.parsed_output as T;
}

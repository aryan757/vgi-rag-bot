export const DEFAULT_CHAT_MODEL = "gpt-4o";

export const titleModel = {
  id: "gpt-4o-mini",
  name: "GPT-4o Mini",
  provider: "openai",
  description: "Fast model for title generation",
};

export type ModelCapabilities = {
  tools: boolean;
  vision: boolean;
  reasoning: boolean;
};

export type ChatModel = {
  id: string;
  name: string;
  provider: string;
  description: string;
  gatewayOrder?: string[];
  reasoningEffort?: "none" | "minimal" | "low" | "medium" | "high";
};

export const chatModels: ChatModel[] = [
  {
    id: "gpt-4o",
    name: "GPT-4o",
    provider: "openai",
    description: "Best quality",
  },
  {
    id: "gpt-4o-mini",
    name: "GPT-4o Mini",
    provider: "openai",
    description: "Faster, cheaper",
  },
];

// Static capabilities — this RAG app talks to OpenAI directly, so there is no
// gateway endpoint to probe. Tools are intentionally disabled: the assistant
// answers purely from retrieved knowledge-base context.
const STATIC_CAPABILITIES: Record<string, ModelCapabilities> = {
  "gpt-4o": { tools: false, vision: true, reasoning: false },
  "gpt-4o-mini": { tools: false, vision: true, reasoning: false },
};

export function getCapabilities(): Promise<Record<string, ModelCapabilities>> {
  return Promise.resolve(STATIC_CAPABILITIES);
}

export const isDemo = process.env.IS_DEMO === "1";

export type GatewayModelWithCapabilities = ChatModel & {
  capabilities: ModelCapabilities;
};

export function getAllGatewayModels(): Promise<GatewayModelWithCapabilities[]> {
  return Promise.resolve(
    chatModels.map((m) => ({
      ...m,
      capabilities: STATIC_CAPABILITIES[m.id] ?? {
        tools: false,
        vision: false,
        reasoning: false,
      },
    }))
  );
}

export function getActiveModels(): ChatModel[] {
  return chatModels;
}

export const allowedModelIds = new Set(chatModels.map((m) => m.id));

export const modelsByProvider = chatModels.reduce(
  (acc, model) => {
    if (!acc[model.provider]) {
      acc[model.provider] = [];
    }
    acc[model.provider].push(model);
    return acc;
  },
  {} as Record<string, ChatModel[]>
);

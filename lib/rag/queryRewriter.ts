import OpenAI from "openai";

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

export async function rewriteQuery(
  messages: Array<{ role: string; content: string }>,
  currentQuestion: string
): Promise<string> {
  // If it's the first message, no rewriting needed.
  if (messages.length < 1) {
    return currentQuestion;
  }

  try {
    // Use a fast, cheap model just for rewriting.
    const response = await openai.chat.completions.create({
      model: "gpt-4o-mini",
      max_tokens: 100,
      temperature: 0,
      messages: [
        {
          role: "system",
          content:
            "You are a query rewriter. Given a conversation history and a follow-up question, rewrite the question to be a complete standalone question that can be answered without the conversation context. Output ONLY the rewritten question, nothing else.",
        },
        {
          role: "user",
          content: `Conversation history:
${messages
  .slice(-4)
  .map((m) => `${m.role}: ${m.content}`)
  .join("\n")}

Follow-up question: ${currentQuestion}

Rewritten standalone question:`,
        },
      ],
    });

    return response.choices[0]?.message?.content?.trim() || currentQuestion;
  } catch {
    // Never let query rewriting break the chat — fall back to the raw question.
    return currentQuestion;
  }
}

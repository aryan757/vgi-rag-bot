import OpenAI from "openai";

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

export async function caption(
  base64Image: string,
  mimeType: string
): Promise<string> {
  const response = await openai.chat.completions.create({
    model: "gpt-4o",
    max_tokens: 300,
    messages: [
      {
        role: "user",
        content: [
          {
            type: "image_url",
            image_url: {
              url: `data:${mimeType};base64,${base64Image}`,
              detail: "high",
            },
          },
          {
            type: "text",
            text: "Describe this image or table in detail. If it is a chart or graph, describe what data it shows, the axes, and key trends. If it is a table, describe the columns and summarize the data. Be specific and thorough — this description will be used for search.",
          },
        ],
      },
    ],
  });

  return response.choices[0]?.message?.content || "No description available.";
}

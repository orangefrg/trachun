import OpenAI from "openai";
import type { CategoryDefinition, ClassifiedItem } from "@trachun/shared";
import { DEFAULT_CATEGORY_ID } from "../config/categories";
import { getEnv } from "./env";

function categoryCatalog(categories: CategoryDefinition[]): string {
  return categories
    .map((c) => {
      const hint = c.description ? ` — typical examples include ${c.description}` : "";
      return `${c.id} (${c.label})${hint}`;
    })
    .join("\n");
}

export async function classifyUnknownItems(
  names: string[],
  categories: CategoryDefinition[],
): Promise<ClassifiedItem[]> {
  const apiKey = getEnv().OPENAI_API_KEY;
  if (!apiKey) {
    return names.map((name) => ({ name, categoryId: DEFAULT_CATEGORY_ID }));
  }
  const client = new OpenAI({ apiKey });
  const allowedIds = categories.map((c) => c.id).join(", ");
  const catalog = categoryCatalog(categories);
  const prompt = `You categorize purchase line items for personal finance (receipt lines).

Allowed category ids (use these exact strings as categoryId):
${allowedIds}

Category guide — each line lists the id, human label, and typical examples. The examples are **not exhaustive**: many real merchants and products are not listed. Infer the best-fitting category from meaning and context, including items similar to the examples.

${catalog}

Return compact JSON: {"items":[{"name":string,"categoryId":string}]}
Include one object per input name, with "name" exactly matching an entry from the list below.
Only use categoryId values from the allowed id list above. Items:`;

  const completion = await client.chat.completions.create({
    model: getEnv().OPENAI_MODEL,
    messages: [
      { role: "system", content: "You output only valid JSON." },
      { role: "user", content: `${prompt}\n${JSON.stringify(names)}` },
    ],
    temperature: 0.1,
  });
  const text = completion.choices[0]?.message?.content ?? "{}";
  try {
    const parsed = JSON.parse(text.replace(/```json|```/g, "").trim()) as {
      items: ClassifiedItem[];
    };
    const allowedSet = new Set(categories.map((c) => c.id));
    return names.map((name) => {
      const hit = parsed.items?.find((i) => i.name === name);
      const id = hit?.categoryId && allowedSet.has(hit.categoryId) ? hit.categoryId : DEFAULT_CATEGORY_ID;
      return { name, categoryId: id };
    });
  } catch {
    return names.map((name) => ({ name, categoryId: DEFAULT_CATEGORY_ID }));
  }
}

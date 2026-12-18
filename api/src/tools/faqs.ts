import type { z } from "zod";

import { searchFaqsArgs } from "../schemas.ts";
import { serializeFaq } from "../serializers.ts";
import { normalizeSearchText } from "../time.ts";
import type { Identity, State } from "../types.ts";
import { success, type ToolResponse } from "./responses.ts";

const FAQ_STOPWORDS = new Set([
  "a", "an", "the", "is", "are", "am", "was", "were", "be", "been", "being",
  "do", "does", "did", "i", "we", "you", "my", "our", "your", "me", "us",
  "to", "of", "for", "in", "on", "at", "by", "with", "from", "about", "as",
  "and", "or", "but", "if", "then", "than", "that", "this", "these", "those",
  "it", "its", "what", "when", "where", "which", "who", "whom", "how", "why",
  "can", "could", "should", "would", "will", "shall", "may", "might", "have",
  "has", "had", "there", "here",
]);

function contentTokens(text: string): string[] {
  const tokens = normalizeSearchText(text)
    .split(" ")
    .filter((token) => token !== "" && !FAQ_STOPWORDS.has(token))
    .map((token) =>
      token.length > 3 && token.endsWith("s") && !token.endsWith("ss")
        ? token.slice(0, -1)
        : token,
    );
  return [...new Set(tokens)];
}

export function handleSearchFaqs(
  state: State,
  identity: Identity,
  args: z.infer<typeof searchFaqsArgs>,
): ToolResponse {
  const queryNorm = normalizeSearchText(args.query);
  if (queryNorm === "") return success({ results: [] });

  const queryTokens = contentTokens(args.query);
  const eligible = state.faqs.filter(
    (faq) =>
      faq.audience === "all" ||
      (faq.audience === "internal" && identity.role === "coach"),
  );

  const scored = eligible
    .map((faq) => {
      const questionNorm = normalizeSearchText(faq.question);
      const answerNorm = normalizeSearchText(faq.answer);
      const questionTokens = new Set(contentTokens(faq.question));
      const answerTokens = new Set(
        contentTokens(`${faq.question} ${faq.answer}`),
      );

      const questionOverlap = queryTokens.filter((token) =>
        questionTokens.has(token),
      ).length;
      const answerOverlap = queryTokens.filter((token) =>
        answerTokens.has(token),
      ).length;

      let score = 0;
      if (queryNorm.length >= 4 && queryNorm === questionNorm) score += 1000;
      else if (queryNorm.length >= 4 && questionNorm.includes(queryNorm))
        score += 300;
      else if (queryNorm.length >= 4 && queryNorm.includes(questionNorm))
        score += 200;
      score += questionOverlap * 10 + answerOverlap;

      const hasQuestionCoverage =
        queryTokens.length > 0 &&
        questionOverlap / queryTokens.length >= 0.6;
      const hasAnswerPhrase =
        queryNorm.length >= 4 && answerNorm.includes(queryNorm);

      return {
        faq,
        score,
        relevant: score > 0 && (hasQuestionCoverage || hasAnswerPhrase),
      };
    })
    .filter((item) => item.relevant)
    .sort(
      (a, b) =>
        b.score - a.score ||
        b.faq.updated_at.localeCompare(a.faq.updated_at) ||
        a.faq.faq_id.localeCompare(b.faq.faq_id),
    )
    .slice(0, 5)
    .map((item) => serializeFaq(item.faq));

  return success({ results: scored });
}

import { supabase } from "./supabase";
import type { CampaignId, Difficulty, QuestionDraft } from "../types";

interface GenerateQuestionInput {
  campaign: Exclude<CampaignId, "geral">;
  topic: string;
  syllabusText: string;
  references: string;
}

interface GeneratedQuestion {
  topic: string;
  prompt: string;
  options: string[];
  answer: number;
  explanation: string;
  optionExplanations: string[];
  difficulty: Difficulty;
  source: string;
}

export async function generateAuthorialQuestion(
  input: GenerateQuestionInput
): Promise<QuestionDraft> {
  if (!supabase) {
    throw new Error("Configure o Supabase antes de usar a geração por IA.");
  }

  const { data, error } = await supabase.functions.invoke<GeneratedQuestion>(
    "generate-question",
    { body: input }
  );

  if (error) {
    throw new Error(error.message || "A geração por IA não foi concluída.");
  }

  if (
    !data ||
    !data.prompt ||
    !Array.isArray(data.options) ||
    data.options.length !== 5 ||
    !Number.isInteger(data.answer) ||
    data.answer < 0 ||
    data.answer > 4 ||
    !data.explanation ||
    !Array.isArray(data.optionExplanations) ||
    data.optionExplanations.length !== 5
  ) {
    throw new Error("A resposta recebida não passou pela validação de formato.");
  }

  return {
    campaign: input.campaign,
    topic: data.topic || input.topic,
    prompt: data.prompt,
    options: data.options,
    answer: data.answer,
    explanation: data.explanation,
    optionExplanations: data.optionExplanations,
    difficulty: data.difficulty || "normal",
    origin: "authorial",
    source: data.source || "Questão autoral gerada por IA; pendente de validação humana.",
    status: "pending"
  };
}

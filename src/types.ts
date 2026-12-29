export type CampaignId = "tecnico" | "analista" | "geral";
export type QuestionOrigin = "official" | "authorial" | "project";
export type QuestionStatus = "pending" | "approved";
export type Difficulty = "facil" | "normal" | "dificil" | "especialista";
export type BattleMode =
  | "arena"
  | "boss"
  | "survival"
  | "nightmare"
  | "revenge"
  | "clock"
  | "teacher"
  | "exam"
  | "elite";

export interface Question {
  id: string;
  campaign: CampaignId;
  topic: string;
  prompt: string;
  options: string[];
  answer: number;
  explanation: string;
  optionExplanations: string[];
  difficulty: Difficulty;
  origin: QuestionOrigin;
  source: string;
  status: QuestionStatus;
}

export interface Attempt {
  id: string;
  questionId: string;
  campaign: CampaignId;
  topic: string;
  correct: boolean;
  selected: number | null;
  date: string;
  mode: BattleMode;
  demo: boolean;
  xp: number;
}

export interface StudySession {
  id: string;
  date: string;
  title: string;
  correct: number;
  total: number;
  campaign: CampaignId;
  demo: boolean;
  simulation: boolean;
}

export interface ReviewItem {
  id: string;
  questionId: string;
  topic: string;
  due: string;
  interval: number;
  misses: number;
  done: boolean;
}

export interface StudyNote {
  id: string;
  title: string;
  body: string;
  source: string;
  campaign: CampaignId;
  date: string;
}

export interface EssayDraft {
  id: string;
  title: string;
  text: string;
  date: string;
}

export interface CampaignProgress {
  xp: number;
  attempts: number;
  correct: number;
  simulations: Array<{
    id: string;
    date: string;
    correct: number;
    total: number;
    accuracy: number;
    mode: BattleMode;
  }>;
}

export interface GameState {
  version: number;
  user: { name: string };
  activeCampaign: "tecnico" | "analista";
  campaignProgress: Record<CampaignId, CampaignProgress>;
  questions: Question[];
  attempts: Attempt[];
  sessions: StudySession[];
  reviews: ReviewItem[];
  notes: StudyNote[];
  essays: EssayDraft[];
  achievements: Array<{ id: string; title: string; date: string }>;
  preferences: { lastMode: BattleMode };
}

export interface QuestionDraft {
  campaign: CampaignId;
  topic: string;
  prompt: string;
  options: string[];
  answer: number;
  explanation: string;
  optionExplanations: string[];
  difficulty: Difficulty;
  origin: QuestionOrigin;
  source: string;
  status: QuestionStatus;
}

import { useEffect, useMemo, useRef, useState } from "react";
import { DEMO_QUESTIONS } from "../data/demoQuestions";
import { supabase } from "../lib/supabase";
import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  Attempt,
  BattleMode,
  CampaignId,
  CampaignProgress,
  GameState,
  Question,
  QuestionDraft,
  ReviewItem,
  StudyNote,
  StudySession,
  EssayDraft
} from "../types";

const STORAGE_KEY = "cuiaba-legacy-local-v1";

function makeId(): string {
  return `id-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
}

function localISODate(date: Date): string {
  const copy = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return copy.toISOString().slice(0, 10);
}

function offsetDate(days: number): string {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return localISODate(date);
}

function demoSessions(): StudySession[] {
  const today = new Date();
  const year = today.getFullYear();
  const month = today.getMonth();
  const lastDay = new Date(year, month + 1, 0).getDate();
  const days = [2, 6, 12, 19, 25].map(day => Math.min(day, lastDay));
  const titles = [
    "Aquecimento tático",
    "Revisão de briefing",
    "Arena de fundamentos",
    "Desafio de precisão",
    "Checagem de estratégia"
  ];
  const scores = [[4, 6], [5, 6], [4, 6], [6, 8], [5, 7]];

  return days.map((day, index) => ({
    id: `demo-session-${index}`,
    date: new Date(year, month, day, 12).toISOString(),
    title: titles[index],
    correct: scores[index][0],
    total: scores[index][1],
    campaign: "geral",
    demo: true,
    simulation: false
  }));
}

function emptyProgress(): CampaignProgress {
  return { xp: 0, attempts: 0, correct: 0, simulations: [] };
}

export function createDefaultState(): GameState {
  return {
    version: 1,
    user: { name: "João Paulo" },
    activeCampaign: "tecnico",
    campaignProgress: {
      tecnico: emptyProgress(),
      analista: emptyProgress(),
      geral: emptyProgress()
    },
    questions: JSON.parse(JSON.stringify(DEMO_QUESTIONS)) as Question[],
    attempts: [],
    sessions: demoSessions(),
    reviews: [],
    notes: [],
    essays: [],
    achievements: [],
    preferences: { lastMode: "arena" }
  };
}

function normalizeState(input: unknown): GameState {
  const fresh = createDefaultState();

  if (!input || typeof input !== "object") return fresh;

  const raw = input as Partial<GameState>;
  const campaignProgress = raw.campaignProgress || fresh.campaignProgress;

  const safeProgress = {
    tecnico: { ...emptyProgress(), ...(campaignProgress.tecnico || {}) },
    analista: { ...emptyProgress(), ...(campaignProgress.analista || {}) },
    geral: { ...emptyProgress(), ...(campaignProgress.geral || {}) }
  };

  return {
    ...fresh,
    ...raw,
    user: { ...fresh.user, ...(raw.user || {}) },
    activeCampaign: raw.activeCampaign === "analista" ? "analista" : "tecnico",
    campaignProgress: safeProgress,
    questions: Array.isArray(raw.questions) ? raw.questions : fresh.questions,
    attempts: Array.isArray(raw.attempts) ? raw.attempts : [],
    sessions: Array.isArray(raw.sessions) ? raw.sessions : fresh.sessions,
    reviews: Array.isArray(raw.reviews) ? raw.reviews : [],
    notes: Array.isArray(raw.notes) ? raw.notes : [],
    essays: Array.isArray(raw.essays) ? raw.essays : [],
    achievements: Array.isArray(raw.achievements) ? raw.achievements : [],
    preferences: { ...fresh.preferences, ...(raw.preferences || {}) }
  };
}

function readStorage(): GameState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createDefaultState();
    return normalizeState(JSON.parse(raw) as unknown);
  } catch {
    return createDefaultState();
  }
}

function writeStorage(value: GameState): boolean {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

function baseXP(question: Question): number {
  if (question.difficulty === "dificil") return 25;
  if (question.difficulty === "especialista") return 40;
  return 10;
}

function getErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message) return error.message;

  if (
    typeof error === "object" &&
    error !== null &&
    "message" in error &&
    typeof error.message === "string"
  ) {
    return error.message;
  }

  return fallback;
}

export function useGame() {
  const [state, setState] = useState<GameState>(readStorage);
  const [storageAvailable, setStorageAvailable] = useState(true);
  const [cloudUserId, setCloudUserId] = useState<string | null>(null);
  const [cloudStatus, setCloudStatus] = useState<
    "local" | "connecting" | "syncing" | "synced" | "error"
  >("local");
  const [cloudError, setCloudError] = useState("");
  const cloudReady = useRef(false);
  const cloudRequest = useRef(0);

  useEffect(() => {
    setStorageAvailable(writeStorage(state));
  }, [state]);

  useEffect(() => {
    const requestId = ++cloudRequest.current;
    let cancelled = false;
    cloudReady.current = false;

    const client = supabase;

    if (!cloudUserId || !client) {
      setCloudStatus("local");
      setCloudError("");

      return () => {
        cancelled = true;
      };
    }

    const cloudClient: SupabaseClient = client;
    const userId = cloudUserId;

    setCloudStatus("connecting");
    setCloudError("");

    async function loadCloudState() {
      const { data, error } = await cloudClient
        .from("user_game_states")
        .select("state")
        .eq("user_id", userId)
        .maybeSingle();

      if (error) throw error;
      if (cancelled || requestId !== cloudRequest.current) return;

      if (data?.state) {
        setState(normalizeState(data.state));
      } else {
        const localState = normalizeState(readStorage());
        const { error: saveError } = await cloudClient
          .from("user_game_states")
          .upsert(
            {
              user_id: userId,
              state: localState,
              updated_at: new Date().toISOString()
            },
            { onConflict: "user_id" }
          );

        if (saveError) throw saveError;
        if (cancelled || requestId !== cloudRequest.current) return;

        setState(localState);
      }

      cloudReady.current = true;
      setCloudStatus("synced");
    }

    void loadCloudState().catch(error => {
      if (cancelled || requestId !== cloudRequest.current) return;

      cloudReady.current = false;
      setCloudStatus("error");
      setCloudError(
        getErrorMessage(error, "Não foi possível carregar os dados online.")
      );
    });

    return () => {
      cancelled = true;
      cloudReady.current = false;
    };
  }, [cloudUserId]);

  useEffect(() => {
    const client = supabase;

    if (!cloudUserId || !client || !cloudReady.current) return;

    const cloudClient: SupabaseClient = client;
    const userId = cloudUserId;
    const requestId = cloudRequest.current;
    const snapshot = state;

    setCloudStatus("syncing");

    const timer = window.setTimeout(() => {
      void (async () => {
        try {
          const { error } = await cloudClient
            .from("user_game_states")
            .upsert(
              {
                user_id: userId,
                state: snapshot,
                updated_at: new Date().toISOString()
              },
              { onConflict: "user_id" }
            );

          if (error) throw error;
          if (requestId !== cloudRequest.current) return;

          setCloudError("");
          setCloudStatus("synced");
        } catch (error) {
          if (requestId !== cloudRequest.current) return;

          setCloudStatus("error");
          setCloudError(
            getErrorMessage(error, "Não foi possível salvar os dados online.")
          );
        }
      })();
    }, 700);

    return () => window.clearTimeout(timer);
  }, [state, cloudUserId]);

  const activeProgress = state.campaignProgress[state.activeCampaign];

  function connectCloud(userId: string | null) {
    setCloudUserId(userId);
  }

  const availableQuestions = useMemo(
    () => state.questions.filter(question => question.status === "approved"),
    [state.questions]
  );

  function selectCampaign(campaign: "tecnico" | "analista") {
    setState(previous => ({ ...previous, activeCampaign: campaign }));
  }

  function addQuestion(draft: QuestionDraft): Question {
    const question: Question = { ...draft, id: makeId() };

    setState(previous => ({
      ...previous,
      questions: [...previous.questions, question]
    }));

    return question;
  }

  function replaceQuestion(question: Question) {
    setState(previous => ({
      ...previous,
      questions: previous.questions.map(item =>
        item.id === question.id ? question : item
      )
    }));
  }

  function deleteQuestion(id: string) {
    setState(previous => ({
      ...previous,
      questions: previous.questions.filter(question => question.id !== id),
      reviews: previous.reviews.filter(review => review.questionId !== id)
    }));
  }

  function recordAttempt(
    question: Question,
    correct: boolean,
    selected: number | null,
    mode: BattleMode
  ): Attempt {
    let created: Attempt | null = null;

    setState(previous => {
      const previousMistake = previous.attempts.some(
        attempt => attempt.questionId === question.id && !attempt.correct
      );
      const xp = correct ? baseXP(question) + (previousMistake ? 15 : 0) : 0;
      const demo = question.origin === "project";

      const attempt: Attempt = {
        id: makeId(),
        questionId: question.id,
        campaign: question.campaign,
        topic: question.topic,
        correct,
        selected,
        date: new Date().toISOString(),
        mode,
        demo,
        xp
      };

      created = attempt;

      const progress = previous.campaignProgress[question.campaign];
      const nextProgress: CampaignProgress = {
        ...progress,
        attempts: progress.attempts + 1,
        correct: progress.correct + (correct ? 1 : 0),
        xp: progress.xp + xp
      };

      let reviews = previous.reviews;

      if (!correct && question.campaign !== "geral") {
        const existing = reviews.find(
          item => item.questionId === question.id && !item.done
        );

        if (existing) {
          reviews = reviews.map(item =>
            item.id === existing.id
              ? { ...item, due: offsetDate(1), misses: item.misses + 1 }
              : item
          );
        } else {
          const newReview: ReviewItem = {
            id: makeId(),
            questionId: question.id,
            topic: question.topic,
            due: offsetDate(1),
            interval: 1,
            misses: 1,
            done: false
          };

          reviews = [...reviews, newReview];
        }
      } else if (correct && question.campaign !== "geral") {
        reviews = reviews.map(item => {
          if (
            item.questionId !== question.id ||
            item.done ||
            item.due > localISODate(new Date())
          ) {
            return item;
          }

          const interval = Math.min(30, Math.max(2, item.interval * 2));
          return { ...item, interval, due: offsetDate(interval) };
        });
      }

      const attempts = [...previous.attempts, attempt];
      const achievements = [...previous.achievements];
      const totalReal = attempts.filter(item => !item.demo).length;
      const correctReal = attempts.filter(
        item => !item.demo && item.correct
      ).length;

      const achievementCandidates = [
        {
          id: "first-answer",
          title: "Primeiro contato",
          condition: totalReal >= 1
        },
        {
          id: "ten-answers",
          title: "Linha de frente",
          condition: totalReal >= 10
        },
        {
          id: "ten-correct",
          title: "Precisão em construção",
          condition: correctReal >= 10
        }
      ];

      for (const item of achievementCandidates) {
        if (
          item.condition &&
          !achievements.some(entry => entry.id === item.id)
        ) {
          achievements.push({
            id: item.id,
            title: item.title,
            date: new Date().toISOString()
          });
        }
      }

      return {
        ...previous,
        attempts,
        reviews,
        achievements,
        campaignProgress: {
          ...previous.campaignProgress,
          [question.campaign]: nextProgress
        }
      };
    });

    return created!;
  }

  function completeSession(input: {
    campaign: CampaignId;
    title: string;
    correct: number;
    total: number;
    simulation: boolean;
    mode: BattleMode;
  }) {
    setState(previous => {
      const session: StudySession = {
        id: makeId(),
        date: new Date().toISOString(),
        title: input.title,
        correct: input.correct,
        total: input.total,
        campaign: input.campaign,
        demo: input.campaign === "geral",
        simulation: input.simulation
      };

      const progress = previous.campaignProgress[input.campaign];
      const simulations = input.simulation
        ? [
            ...progress.simulations,
            {
              id: makeId(),
              date: session.date,
              correct: input.correct,
              total: input.total,
              accuracy: input.total
                ? Math.round((input.correct / input.total) * 100)
                : 0,
              mode: input.mode
            }
          ].slice(-50)
        : progress.simulations;

      return {
        ...previous,
        sessions: [...previous.sessions, session],
        campaignProgress: {
          ...previous.campaignProgress,
          [input.campaign]: { ...progress, simulations }
        }
      };
    });
  }

  function markReviewDone(reviewId: string) {
    setState(previous => ({
      ...previous,
      reviews: previous.reviews.map(review =>
        review.id === reviewId ? { ...review, done: true } : review
      )
    }));
  }

  function addNote(note: Omit<StudyNote, "id" | "date">) {
    setState(previous => ({
      ...previous,
      notes: [
        ...previous.notes,
        { ...note, id: makeId(), date: new Date().toISOString() }
      ]
    }));
  }

  function deleteNote(id: string) {
    setState(previous => ({
      ...previous,
      notes: previous.notes.filter(note => note.id !== id)
    }));
  }

  function addEssay(essay: Omit<EssayDraft, "id" | "date">) {
    setState(previous => ({
      ...previous,
      essays: [
        ...previous.essays,
        { ...essay, id: makeId(), date: new Date().toISOString() }
      ]
    }));
  }

  function deleteEssay(id: string) {
    setState(previous => ({
      ...previous,
      essays: previous.essays.filter(essay => essay.id !== id)
    }));
  }

  function setUserName(name: string) {
    setState(previous => ({
      ...previous,
      user: { ...previous.user, name }
    }));
  }

  function setLastMode(mode: BattleMode) {
    setState(previous => ({
      ...previous,
      preferences: { ...previous.preferences, lastMode: mode }
    }));
  }

  function clearExamples() {
    setState(previous => {
      const demoIds = new Set(
        previous.questions
          .filter(question => question.origin === "project")
          .map(question => question.id)
      );

      return {
        ...previous,
        questions: previous.questions.filter(
          question => question.origin !== "project"
        ),
        attempts: previous.attempts.filter(
          attempt => !demoIds.has(attempt.questionId)
        ),
        reviews: previous.reviews.filter(
          review => !demoIds.has(review.questionId)
        ),
        sessions: previous.sessions.filter(session => !session.demo)
      };
    });
  }

  function replaceAll(input: unknown) {
    setState(normalizeState(input));
  }

  function resetAll() {
    setState(createDefaultState());
  }

  return {
    state,
    activeProgress,
    availableQuestions,
    storageAvailable,
    cloudStatus,
    cloudError,
    connectCloud,
    selectCampaign,
    addQuestion,
    replaceQuestion,
    deleteQuestion,
    recordAttempt,
    completeSession,
    markReviewDone,
    addNote,
    deleteNote,
    addEssay,
    deleteEssay,
    setUserName,
    setLastMode,
    clearExamples,
    replaceAll,
    resetAll
  };
}

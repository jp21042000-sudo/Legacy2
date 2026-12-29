import { useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import type {
  Attempt,
  BattleMode,
  CampaignId,
  Difficulty,
  GameState,
  Question,
  QuestionDraft
} from "./types";
import { Sidebar, type PageId } from "./components/Sidebar";
import { StatCard } from "./components/StatCard";
import { useGame } from "./hooks/useGame";
import { generateAuthorialQuestion } from "./lib/ai";
import { supabase, supabaseConfigured } from "./lib/supabase";
import type { Session } from "@supabase/supabase-js";

const CAMPAIGN_NAMES: Record<CampaignId, string> = {
  tecnico: "Técnico Legislativo",
  analista: "Analista Legislativo – TI",
  geral: "Treino do projeto"
};

const PAGE_NAMES: Record<PageId, string> = {
  dashboard: "CENTRAL",
  campaigns: "CAMPANHAS",
  battle: "BATALHAS",
  review: "REVISÃO INTELIGENTE",
  radar: "RADAR DE APROVAÇÃO",
  library: "BIBLIOTECA",
  admin: "BANCO E ADMINISTRAÇÃO",
  settings: "DADOS E CONFIGURAÇÕES"
};

const MODE_LABELS: Record<BattleMode, string> = {
  arena: "Arena Selecon",
  boss: "Boss Fight",
  survival: "Sobrevivência",
  nightmare: "Modo Pesadelo",
  revenge: "Revanche",
  clock: "Contra o relógio",
  teacher: "Modo Professor",
  exam: "Modo Prova",
  elite: "Modo Elite"
};

interface RoundItem {
  question: Question;
  choices: Array<{ text: string; originalIndex: number }>;
  selectedIndex: number | null;
  correct: boolean | null;
}

interface RoundState {
  campaign: CampaignId;
  mode: BattleMode;
  seconds: number;
  items: RoundItem[];
  index: number;
  locked: boolean;
  simulation: boolean;
}

interface RoundResult {
  round: RoundState;
  correct: number;
  total: number;
  xp: number;
  stoppedEarly: boolean;
}

function makeId() {
  return `local-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function shuffle<T,>(items: T[]): T[] {
  const result = [...items];
  for (let index = result.length - 1; index > 0; index -= 1) {
    const next = Math.floor(Math.random() * (index + 1));
    [result[index], result[next]] = [result[next], result[index]];
  }
  return result;
}

function todayISO() {
  const date = new Date();
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

function formatDate(value: string) {
  const date = new Date(value.includes("T") ? value : `${value}T12:00:00`);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "short" }).format(date);
}

function percent(value: number, total: number) {
  return total ? Math.round(value / total * 100) : 0;
}

function rankFor(xp: number) {
  const ranks: Array<[number, string]> = [
    [0, "Recruta"], [250, "Soldado"], [600, "Cabo"], [1100, "Sargento"],
    [1800, "Tenente"], [2800, "Capitão"], [4200, "Major"], [6000, "Coronel"],
    [8200, "General"], [11000, "Lenda da Câmara"]
  ];
  return ranks.filter(([threshold]) => xp >= threshold).at(-1)?.[1] || "Recruta";
}

function difficultyName(value: Difficulty) {
  return {
    facil: "Fácil",
    normal: "Intermediária",
    dificil: "Difícil",
    especialista: "Especialista"
  }[value];
}

function originName(value: Question["origin"]) {
  return {
    official: "Oficial",
    authorial: "Autoral",
    project: "Demonstrativa · briefing"
  }[value];
}

function Info({ children, tone = "" }: { children: ReactNode; tone?: string }) {
  return <div className={`notice ${tone}`}>{children}</div>;
}

function FooterNote() {
  return (
    <div className="footer-note">
      Dados salvos neste navegador. Use Exportar para guardar uma cópia ou levar para outro aparelho.
    </div>
  );
}

function nearDuplicate(prompt: string, questions: Question[]) {
  const normalize = (value: string) =>
    value.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
      .replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/).filter(word => word.length > 2);
  const words = new Set(normalize(prompt));
  if (!words.size) return false;

  return questions.some(question => {
    const other = new Set(normalize(question.prompt));
    const intersection = [...words].filter(word => other.has(word)).length;
    const union = new Set([...words, ...other]).size;
    return union > 0 && intersection / union >= 0.8;
  });
}

export default function App() {
  const game = useGame();
  const { state } = game;
  const [page, setPage] = useState<PageId>("dashboard");
  const [round, setRound] = useState<RoundState | null>(null);
  const [result, setResult] = useState<RoundResult | null>(null);
  const [pool, setPool] = useState<CampaignId>("geral");
  const [mode, setMode] = useState<BattleMode>(state.preferences.lastMode);
  const [questionCount, setQuestionCount] = useState("all");
  const [secondsPerQuestion, setSecondsPerQuestion] = useState(30);
  const [secondsLeft, setSecondsLeft] = useState(30);
  const [toast, setToast] = useState("");
  const [session, setSession] = useState<Session | null>(null);
  const [authMessage, setAuthMessage] = useState("");
  const [authBusy, setAuthBusy] = useState(false);
  const [signUp, setSignUp] = useState(false);
  const [busyAI, setBusyAI] = useState(false);
  const [importBusy, setImportBusy] = useState(false);
  const syllabusRef = useRef<HTMLTextAreaElement>(null);
  const referenceRef = useRef<HTMLInputElement>(null);
  const toastTimer = useRef<number | undefined>(undefined);

  useEffect(() => {
    if (!supabase) return;
    let active = true;
    void supabase.auth.getSession().then(({ data }) => {
      if (active) setSession(data.session);
    });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
    });
    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    game.connectCloud(session?.user.id ?? null);
  }, [session?.user.id]);

  useEffect(() => {
    if (!round || round.mode !== "clock" || round.locked) return;
    if (secondsLeft <= 0) {
      submitAnswer(null, true);
      return;
    }
    const timer = window.setTimeout(() => setSecondsLeft(value => value - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [round?.index, round?.locked, round?.mode, secondsLeft]);

  function notify(message: string) {
    setToast(message);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(""), 3000);
  }

  function navigate(next: PageId) {
    setPage(next);
    if (next === "battle" && !round) setResult(null);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function changeCampaign() {
    const next = state.activeCampaign === "tecnico" ? "analista" : "tecnico";
    game.selectCampaign(next);
    setPool(next);
    notify("Campanha alterada. As estatísticas permanecem separadas.");
  }

  function questionPool(campaign: CampaignId) {
    return state.questions.filter(question =>
      question.status === "approved" && question.campaign === campaign
    );
  }

  function startRound(requestedMode?: BattleMode, onlyWrong?: Question[]) {
    const chosenMode = requestedMode || mode;
    const selectedPool = pool;
    let candidates = onlyWrong || questionPool(selectedPool);

    if (chosenMode === "revenge" && !onlyWrong) {
      const missedIds = new Set(
        state.attempts.filter(attempt => !attempt.correct).map(attempt => attempt.questionId)
      );
      candidates = candidates.filter(question => missedIds.has(question.id));
    }

    if (chosenMode === "nightmare") {
      const difficult = candidates.filter(question =>
        question.difficulty === "dificil" || question.difficulty === "especialista"
      );
      if (difficult.length) candidates = difficult;
      else if (candidates.length) notify("Não há questões difíceis nesta fonte; serão usadas as questões disponíveis.");
    }

    if (!candidates.length) {
      notify(chosenMode === "revenge"
        ? "Não há questões erradas disponíveis para revanche."
        : "Não há questões validadas nesta trilha. Use o treino demonstrativo ou cadastre questões.");
      return;
    }

    let chosen = shuffle(candidates);
    if (questionCount !== "all" && !onlyWrong) {
      chosen = chosen.slice(0, Math.min(Number(questionCount), chosen.length));
    }

    const items: RoundItem[] = chosen.map(question => ({
      question,
      choices: shuffle(question.options.map((text, originalIndex) => ({ text, originalIndex }))),
      selectedIndex: null,
      correct: null
    }));

    const nextRound: RoundState = {
      campaign: selectedPool,
      mode: chosenMode,
      seconds: secondsPerQuestion,
      items,
      index: 0,
      locked: false,
      simulation: ["boss", "exam", "elite"].includes(chosenMode)
    };

    game.setLastMode(chosenMode);
    setMode(chosenMode);
    setResult(null);
    setRound(nextRound);
    setSecondsLeft(secondsPerQuestion);
    setPage("battle");
  }

  function finishRound(finalRound: RoundState, stoppedEarly = false) {
    const answered = finalRound.items.filter(item => item.correct !== null);
    const correct = answered.filter(item => item.correct).length;
    const xp = answered.reduce((sum, item) => {
      const attempt = state.attempts.find(a =>
        a.questionId === item.question.id &&
        a.date &&
        a.mode === finalRound.mode
      );
      return sum + (attempt?.xp || 0);
    }, 0);

    game.completeSession({
      campaign: finalRound.campaign,
      title: `${MODE_LABELS[finalRound.mode]} · ${CAMPAIGN_NAMES[finalRound.campaign]}`,
      correct,
      total: answered.length,
      simulation: finalRound.simulation,
      mode: finalRound.mode
    });

    setResult({
      round: finalRound,
      correct,
      total: answered.length,
      xp,
      stoppedEarly
    });
    setRound(null);
    setPage("battle");
  }

  function submitAnswer(displayIndex: number | null, timeout = false) {
    if (!round || round.locked) return;
    const current = round.items[round.index];
    const originalIndex = displayIndex === null ? null : current.choices[displayIndex].originalIndex;
    const correct = originalIndex === current.question.answer;
    const updatedItem: RoundItem = {
      ...current,
      selectedIndex: timeout ? null : displayIndex,
      correct
    };
    game.recordAttempt(current.question, correct, originalIndex, round.mode);

    const updatedRound: RoundState = {
      ...round,
      locked: true,
      items: round.items.map((item, index) => index === round.index ? updatedItem : item)
    };

    if (round.mode === "survival" && !correct) {
      finishRound(updatedRound, true);
      return;
    }

    setRound(updatedRound);
    if (timeout) notify("Tempo encerrado. A resposta foi registrada como erro.");
  }

  function nextQuestion() {
    if (!round) return;
    if (round.index + 1 >= round.items.length) {
      finishRound(round);
      return;
    }
    setRound({
      ...round,
      index: round.index + 1,
      locked: false,
      items: round.items.map((item, index) =>
        index === round.index + 1 ? { ...item, choices: shuffle(item.choices) } : item
      )
    });
    setSecondsLeft(round.seconds);
  }

  function retryWrong() {
    if (!result) return;
    const wrongQuestions = result.round.items
      .filter(item => item.correct === false)
      .map(item => item.question);
    if (!wrongQuestions.length) return;
    startRound("revenge", wrongQuestions);
  }

  function restartRound() {
    if (!result) return;
    setPool(result.round.campaign);
    setMode(result.round.mode);
    setResult(null);
    window.setTimeout(() => startRound(result.round.mode), 0);
  }

  function saveQuestion(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const options = String(form.get("options") || "").split("\n").map(item => item.trim()).filter(Boolean);
    const answer = Number(form.get("answer"));
    const origin = String(form.get("origin")) as Question["origin"];
    const prompt = String(form.get("prompt") || "").trim();
    const source = String(form.get("source") || "").trim();

    if (options.length < 2 || options.length > 5) {
      notify("Informe de duas a cinco alternativas, uma por linha.");
      return;
    }
    if (!Number.isInteger(answer) || answer < 0 || answer >= options.length) {
      notify("Selecione uma alternativa correta que exista na lista.");
      return;
    }
    if (origin === "official" && !source) {
      notify("Informe a fonte real da questão oficial.");
      return;
    }
    if (nearDuplicate(prompt, state.questions) && !window.confirm("Foi encontrada uma questão muito parecida. Deseja cadastrar mesmo assim?")) {
      return;
    }

    const difficulty = String(form.get("difficulty")) as Difficulty;
    const draft: QuestionDraft = {
      campaign: String(form.get("campaign")) as CampaignId,
      topic: String(form.get("topic") || "").trim(),
      prompt,
      options,
      answer,
      explanation: String(form.get("explanation") || "").trim(),
      optionExplanations: options.map((_, index) =>
        index === answer ? "Resposta correta." : "Revise o comentário para esta alternativa."
      ),
      difficulty,
      origin,
      source: source || "Questão autoral cadastrada pelo usuário",
      status: "pending"
    };

    game.addQuestion(draft);
    event.currentTarget.reset();
    notify("Questão salva como pendente de validação.");
  }

  async function generateQuestion(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const topic = String(new FormData(event.currentTarget).get("topic") || "").trim();
    const campaign = String(new FormData(event.currentTarget).get("campaign")) as Exclude<CampaignId, "geral">;
    const syllabusText = syllabusRef.current?.value.trim() || "";
    const references = referenceRef.current?.value.trim() || "";

    if (!topic || !syllabusText) {
      notify("Informe o tópico e cole o trecho correspondente do edital.");
      return;
    }
    if (!session) {
      notify("Entre em uma conta Supabase para usar a geração segura por IA.");
      return;
    }

    setBusyAI(true);
    try {
      const draft = await generateAuthorialQuestion({ campaign, topic, syllabusText, references });
      game.addQuestion(draft);
      notify("Questão autoral gerada e salva como pendente de validação.");
    } catch (error) {
      notify(error instanceof Error ? error.message : "Não foi possível gerar a questão.");
    } finally {
      setBusyAI(false);
    }
  }

  function toggleQuestion(question: Question) {
    if (question.status === "approved") {
      game.replaceQuestion({ ...question, status: "pending" });
      notify("Questão retirada das batalhas.");
      return;
    }
    if (!question.topic || !question.prompt || question.options.length < 2 ||
        question.answer < 0 || question.answer >= question.options.length ||
        !question.explanation || !question.source) {
      notify("A questão precisa de tópico, enunciado, alternativas, gabarito, comentário e fonte.");
      return;
    }
    game.replaceQuestion({ ...question, status: "approved" });
    notify("Questão validada neste banco local.");
  }

  function saveNote(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const title = String(form.get("title") || "").trim();
    const body = String(form.get("body") || "").trim();
    if (!title || !body) {
      notify("Preencha o título e o texto da anotação.");
      return;
    }
    game.addNote({
      title,
      body,
      source: String(form.get("source") || "").trim(),
      campaign: String(form.get("campaign")) as CampaignId
    });
    event.currentTarget.reset();
    notify("Anotação salva neste aparelho.");
  }

  function saveEssay(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = String(form.get("text") || "").trim();
    if (!text) {
      notify("Escreva o rascunho antes de salvar.");
      return;
    }
    game.addEssay({
      title: String(form.get("title") || "").trim() || "Rascunho sem título",
      text
    });
    event.currentTarget.reset();
    notify("Rascunho salvo sem atribuição de nota oficial.");
  }

  function exportData() {
    const payload = {
      app: "CUIABÁ LEGACY — Operação Aprovação",
      version: 1,
      exportedAt: new Date().toISOString(),
      data: state
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `cuiaba-legacy-${todayISO()}.json`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
    notify("Exportação iniciada.");
  }

  function importData(event: FormEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    if (!file) return;
    setImportBusy(true);
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result)) as { data?: GameState } | GameState;
        const imported = "data" in parsed && parsed.data ? parsed.data : parsed;
        if (!imported || !Array.isArray((imported as GameState).questions) ||
            !Array.isArray((imported as GameState).attempts)) {
          throw new Error("O arquivo não tem a estrutura esperada.");
        }
        if (window.confirm("A importação substituirá os dados salvos neste navegador. Continuar?")) {
          game.replaceAll(imported);
          notify("Dados importados.");
        }
      } catch (error) {
        notify(error instanceof Error ? error.message : "Arquivo JSON inválido.");
      } finally {
        setImportBusy(false);
        event.currentTarget.value = "";
      }
    };
    reader.onerror = () => {
      setImportBusy(false);
      notify("Não foi possível ler o arquivo.");
    };
    reader.readAsText(file);
  }

  async function authenticate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase) return;
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email") || "");
    const password = String(form.get("password") || "");
    setAuthBusy(true);
    setAuthMessage("");
    try {
      const response = signUp
        ? await supabase.auth.signUp({ email, password })
        : await supabase.auth.signInWithPassword({ email, password });
      if (response.error) throw response.error;
      setAuthMessage(signUp
        ? "Cadastro enviado. Se o projeto exigir confirmação de e-mail, confirme antes de entrar."
        : "Sessão iniciada.");
    } catch (error) {
      setAuthMessage(error instanceof Error ? error.message : "Não foi possível autenticar.");
    } finally {
      setAuthBusy(false);
    }
  }

  async function signOut() {
    if (!supabase) return;
    const { error } = await supabase.auth.signOut();
    setAuthMessage(error ? error.message : "Sessão encerrada.");
  }

  const realAttempts = useMemo(
    () => state.attempts.filter(attempt => attempt.campaign === state.activeCampaign && !attempt.demo),
    [state.attempts, state.activeCampaign]
  );
  const dueReviews = state.reviews.filter(review => !review.done && review.due <= todayISO());
  const activeQuestions = state.questions.filter(question => question.campaign === state.activeCampaign);
  const mastery = useMemo(() => {
    const grouped = new Map<string, Attempt[]>();
    for (const attempt of realAttempts.slice(-100)) {
      const rows = grouped.get(attempt.topic) || [];
      rows.push(attempt);
      grouped.set(attempt.topic, rows);
    }
    return [...grouped.entries()].map(([topic, rows]) => {
      const recent = rows.slice(-20);
      const accuracy = recent.filter(row => row.correct).length / recent.length;
      const confidence = Math.min(1, recent.length / 5);
      const score = Math.round(accuracy * confidence * 100);
      const level = recent.length >= 5 && score >= 80
        ? "Alto"
        : recent.length >= 3 && score >= 50 ? "Intermediário" : "Baixo";
      return { topic, rows: recent, score, level };
    }).sort((a, b) => a.score - b.score);
  }, [realAttempts]);

  async function deleteAccountSession() {
    await signOut();
  }

  function campaignCard(campaign: "tecnico" | "analista") {
    const progress = state.campaignProgress[campaign];
    const selected = state.activeCampaign === campaign;
    const totalQuestions = state.questions.filter(q => q.campaign === campaign && q.status === "approved").length;
    const level = Math.floor(progress.xp / 1000) + 1;
    return (
      <article className="card campaign-card" key={campaign}>
        <div className="campaign-top">
          <div className="campaign-icon">{campaign === "tecnico" ? "◈" : "⌘"}</div>
          <span className={`badge ${selected ? "blue" : ""}`}>{selected ? "Selecionada" : "Trilha independente"}</span>
        </div>
        <div className="card-title">{CAMPAIGN_NAMES[campaign]}</div>
        <div className="small muted">{campaign === "tecnico" ? "Campanha de nível médio" : "Campanha de nível superior · tecnologia"}</div>
        <div className="stat-row"><span>Nível {level} · {rankFor(progress.xp)}</span><span>{progress.xp.toLocaleString("pt-BR")} XP</span></div>
        <div className="progress-line"><span style={{ width: `${progress.xp % 1000 / 10}%` }} /></div>
        <div className="stat-row"><span>{totalQuestions} questão(ões) validadas</span><span>{progress.attempts} respostas</span></div>
        <button
          className={`btn ${selected ? "" : "primary"} small-btn`}
          disabled={selected}
          onClick={() => { game.selectCampaign(campaign); setPool(campaign); }}
          type="button"
        >
          {selected ? "Campanha atual" : "Selecionar campanha"}
        </button>
      </article>
    );
  }

  function renderDashboard() {
    const progress = game.activeProgress;
    const daily = state.attempts.filter(attempt => attempt.date.slice(0, 10) === todayISO() && !attempt.demo);
    const correctToday = daily.filter(attempt => attempt.correct).length;
    const sessions = state.sessions.filter(item => !item.demo && item.campaign === state.activeCampaign).slice(-7);
    const sampleSessions = state.sessions.filter(item => item.demo);
    const accuracy = percent(progress.correct, progress.attempts);

    return (
      <>
        <section className="hero">
          <div className="hero-copy">
            <div className="hero-kicker">OPERAÇÃO APROVAÇÃO · CUIABÁ</div>
            <div className="hero-title">CUIABÁ <span>LEGACY</span></div>
            <p>Não estude para tentar. Treine para conquistar. Construa precisão, recupere seus erros e avance com uma campanha de cada vez.</p>
            <div className="hero-actions">
              <button className="btn primary" onClick={() => navigate("campaigns")} type="button">▶ Continuar campanha</button>
              <button className="btn" onClick={() => navigate("battle")} type="button">⚔ Iniciar batalha</button>
            </div>
          </div>
          <div className="hero-emblem" aria-hidden="true">✦</div>
        </section>

        <div className="section-head"><h2>Estado da missão</h2><span className="badge blue">{CAMPAIGN_NAMES[state.activeCampaign]}</span></div>
        <section className="grid grid-4">
          <StatCard label="Experiência da campanha" value={`${progress.xp.toLocaleString("pt-BR")} XP`} detail={`Nível ${Math.floor(progress.xp / 1000) + 1} · ${rankFor(progress.xp)}`} icon="✦" />
          <StatCard label="Precisão registrada" value={progress.attempts ? `${accuracy}%` : "—"} detail={`${progress.correct} acertos em ${progress.attempts} respostas`} icon="◎" />
          <StatCard label="Questões respondidas" value={progress.attempts} detail={`${progress.attempts - progress.correct} erros registrados`} icon="⚔" />
          <StatCard label="Revisões vencidas" value={dueReviews.length} detail={`${daily.length}/10 respostas na missão diária`} icon="↻" />
        </section>

        <div className="section-head"><h2>Escolha sua campanha</h2><button className="btn small-btn" onClick={() => navigate("campaigns")} type="button">Ver trilhas</button></div>
        <section className="grid grid-2">{campaignCard("tecnico")}{campaignCard("analista")}</section>

        <section className="grid grid-2" style={{ marginTop: 15 }}>
          <div className="card">
            <div className="section-head compact"><h2>Desempenho recente</h2><span className="badge">Individual</span></div>
            {sessions.length ? (
              <div className="chart">
                {sessions.map(item => (
                  <div className="chart-col" key={item.id}>
                    <div className="chart-bar" style={{ height: `${Math.max(5, percent(item.correct, item.total))}%` }} />
                    <span className="chart-label">{formatDate(item.date)}</span>
                  </div>
                ))}
              </div>
            ) : <div className="empty">Seu histórico real aparecerá aqui depois de uma batalha nesta campanha.</div>}
            <p className="small muted">Percentual por sessão registrada. O painel não inventa dados de concorrentes.</p>
          </div>
          <div className="card">
            <div className="section-head compact"><h2>Missões de campo</h2><span className="badge gold">Hoje</span></div>
            <div className="weekly-item"><div><strong className="small">Ritmo de combate</strong><div className="record-sub">Responder 10 questões</div></div><span className="badge blue">{Math.min(10, daily.length)}/10</span></div>
            <div className="weekly-item"><div><strong className="small">Precisão tática</strong><div className="record-sub">Alcançar 80% nas respostas de hoje</div></div><span className="badge">{daily.length ? `${percent(correctToday, daily.length)}%` : "—"}</span></div>
            <div className="weekly-item"><div><strong className="small">Recuperar terreno</strong><div className="record-sub">Revisar questões vencidas</div></div><span className={`badge ${dueReviews.length ? "gold" : "green"}`}>{dueReviews.length || "Em dia"}</span></div>
          </div>
        </section>

        <div className="section-head"><h2>Radar de domínio</h2><button className="btn small-btn" onClick={() => navigate("radar")} type="button">Abrir diagnóstico</button></div>
        {mastery.length ? <section className="heatmap">{mastery.slice(0, 4).map(renderHeatItem)}</section> : (
          <Info tone="info">Ainda não há desempenho real por assunto nesta campanha. As sessões de exemplo não entram nas estatísticas.</Info>
        )}

        <div className="section-head"><h2>Atividade demonstrativa</h2><span className="badge gold">{sampleSessions.length} exemplos</span></div>
        <section className="card flat">
          <p className="small muted">Registros de demonstração para mostrar a interface. Eles não contam como desempenho, XP ou respostas reais.</p>
          {sampleSessions.length ? sampleSessions.map(item => (
            <div className="record-row" key={item.id}>
              <div><div className="record-title">{item.title}</div><div className="record-sub">{formatDate(item.date)} · exemplo</div></div>
              <span className="badge">{item.correct}/{item.total}</span>
            </div>
          )) : <div className="empty">Os exemplos foram removidos.</div>}
          <button className="btn danger small-btn" onClick={() => {
            if (window.confirm("Remover registros e questões demonstrativas sem apagar seu progresso real?")) {
              game.clearExamples();
              notify("Exemplos removidos.");
            }
          }} type="button">Limpar exemplos</button>
        </section>
      </>
    );
  }

  function renderCampaigns() {
    const curriculum = state.activeCampaign === "tecnico"
      ? ["Conhecimentos básicos", "Legislação prevista no edital", "Conhecimentos específicos do cargo"]
      : ["Fundamentos de TI previstos no edital", "Conhecimentos específicos", "Desafios técnicos e aplicação"];
    const modes: Array<[BattleMode, string, string]> = [
      ["arena", "Arena Selecon", "Questões individuais no estilo de banca, com origem identificada."],
      ["boss", "Boss Fight", "Sessão de várias questões disponíveis no banco."],
      ["survival", "Sobrevivência", "A rodada termina no primeiro erro."],
      ["nightmare", "Modo Pesadelo", "Prioriza questões difíceis e especialistas cadastradas."],
      ["revenge", "Revanche", "Refaz questões erradas já cadastradas."],
      ["clock", "Contra o relógio", "Usa temporizador configurável por questão."],
      ["teacher", "Modo Professor", "Exibe explicações depois de cada resposta."],
      ["exam", "Modo Prova", "Oculta os comentários até o resultado final."],
      ["elite", "Modo Elite", "Compara simulados do próprio candidato, sem ranking inventado."]
    ];

    return (
      <>
        <div className="page-title-row"><div><div className="eyebrow">Duas trilhas · progresso independente</div><h1>Campanhas</h1><p className="lead">Alterne entre os cargos sem misturar XP, respostas ou evolução.</p></div><button className="btn primary" onClick={() => navigate("admin")} type="button">＋ Cadastrar questão</button></div>
        <section className="grid grid-2">{campaignCard("tecnico")}{campaignCard("analista")}</section>
        <div className="section-head"><h2>Trilha ativa: {CAMPAIGN_NAMES[state.activeCampaign]}</h2><span className="badge blue">Nível {Math.floor(game.activeProgress.xp / 1000) + 1}</span></div>
        <section className="grid grid-2">
          <div className="card">
            <h3>Módulos para estruturar</h3>
            <p className="small muted">São agrupadores de organização, não confirmação de disciplinas cobradas. O edital e suas retificações devem ser cadastrados antes de detalhar a trilha.</p>
            <div className="check-list">{curriculum.map((item, index) => <div className="check-line" key={item}><span className="badge">{String(index + 1).padStart(2, "0")}</span>{item}</div>)}</div>
          </div>
          <div className="card">
            <h3>Questões desta trilha</h3>
            <p className="small muted">{activeQuestions.filter(q => q.status === "approved").length} validadas · {activeQuestions.filter(q => q.status === "pending").length} pendentes</p>
            {activeQuestions.length ? activeQuestions.slice(0, 6).map(question => (
              <div className="record-row" key={question.id}>
                <div><div className="record-title">{question.topic}</div><div className="record-sub">{question.source}</div></div>
                <span className={`badge ${question.status === "approved" ? "green" : "gold"}`}>{question.status === "approved" ? "Validada" : "Pendente"}</span>
              </div>
            )) : <div className="empty">Nenhuma questão cadastrada nesta campanha. As questões demonstrativas ficam separadas do conteúdo oficial.</div>}
          </div>
        </section>
        <div className="section-head"><h2>Modos de treinamento</h2></div>
        <section className="grid grid-3">
          {modes.map(([id, title, description]) => (
            <button className="card mode-card" key={id} onClick={() => { setMode(id); setPool(state.activeCampaign); navigate("battle"); }} type="button">
              <span className="campaign-icon">⚔</span><div className="card-title">{title}</div><div className="small muted">{description}</div>
            </button>
          ))}
        </section>
        <FooterNote />
      </>
    );
  }

  function renderBattle() {
    if (result) return renderResult();
    if (round) return renderActiveRound();

    const availableCount = questionPool(pool).length;
    const wrongCount = state.attempts.filter(attempt => !attempt.correct).length;
    const sources: CampaignId[] = ["geral", "tecnico", "analista"];

    return (
      <>
        <div className="page-title-row"><div><div className="eyebrow">Escolha a missão</div><h1>Central de batalhas</h1><p className="lead">Alternativas embaralhadas a cada rodada. O histórico guarda suas respostas.</p></div><span className="badge gold">Banco disponível: {availableCount}</span></div>
        <Info tone="info">O treino demonstrativo aborda o briefing do projeto, não o conteúdo do concurso. Não há disciplinas oficiais cadastradas sem o edital e suas retificações.</Info>
        <section className="card" style={{ marginTop: 15 }}>
          <div className="form-grid">
            <div className="field"><label htmlFor="battle-pool">Fonte da rodada</label><select id="battle-pool" value={pool} onChange={event => setPool(event.target.value as CampaignId)}>
              {sources.map(campaign => <option value={campaign} key={campaign}>{CAMPAIGN_NAMES[campaign]} · {questionPool(campaign).length} questões</option>)}
            </select></div>
            <div className="field"><label htmlFor="battle-mode">Modo</label><select id="battle-mode" value={mode} onChange={event => setMode(event.target.value as BattleMode)}>
              {Object.entries(MODE_LABELS).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
            </select></div>
            <div className="field"><label htmlFor="battle-count">Questões na rodada</label><select id="battle-count" value={questionCount} onChange={event => setQuestionCount(event.target.value)}>
              <option value="all">Todas as disponíveis</option><option value="5">Até 5</option><option value="10">Até 10</option><option value="20">Até 20</option><option value="40">Até 40</option>
            </select></div>
            <div className="field"><label htmlFor="battle-time">Tempo por questão</label><select id="battle-time" value={secondsPerQuestion} onChange={event => setSecondsPerQuestion(Number(event.target.value))}>
              {[20, 30, 45, 60].map(value => <option value={value} key={value}>{value} segundos</option>)}
            </select></div>
          </div>
          <div className="button-row" style={{ marginTop: 16 }}>
            <button className="btn primary" onClick={() => startRound()} type="button">Iniciar rodada</button>
            <button className="btn" onClick={() => navigate("admin")} type="button">Cadastrar questões</button>
            <span className="badge">{wrongCount} erro(s) para revanche</span>
          </div>
        </section>
        <section className="grid grid-3" style={{ marginTop: 15 }}>
          <div className="card flat"><div className="eyebrow">Motor adaptativo</div><h3>Erros viram revisões</h3><p className="small muted">Questões de campanha erradas entram em uma fila local de revisão.</p></div>
          <div className="card flat"><div className="eyebrow">Origem identificada</div><h3>Fonte sempre visível</h3><p className="small muted">Questões oficiais precisam de prova ou fonte identificável; questões autorais ficam marcadas.</p></div>
          <div className="card flat"><div className="eyebrow">Modo Elite</div><h3>Seu histórico, sem concorrentes fictícios</h3><p className="small muted">A média é baseada somente em simulados que você concluiu.</p></div>
        </section>
        <FooterNote />
      </>
    );
  }

  function renderActiveRound() {
    if (!round) return null;
    const item = round.items[round.index];
    const q = item.question;
    const showExplanation = round.locked && round.mode !== "exam";
    const selectedOriginal = item.selectedIndex === null
      ? null
      : item.choices[item.selectedIndex]?.originalIndex;

    return (
      <>
        <div className="page-title-row">
          <div><div className="eyebrow">{MODE_LABELS[round.mode]} · {CAMPAIGN_NAMES[round.campaign]}</div><h1>Combate em andamento</h1><p className="lead">Questão {round.index + 1} de {round.items.length}</p></div>
          {round.mode === "clock"
            ? <span className="timer">00:{String(secondsLeft).padStart(2, "0")}</span>
            : <span className="badge blue">{round.mode === "exam" ? "Gabarito ao final" : "Responda com atenção"}</span>}
        </div>
        <div className="question-box">
          <article className="card">
            <div className="question-head">
              <span className="badge">{q.topic || "Assunto não informado"}</span>
              <span className={`badge ${q.origin === "official" ? "green" : q.origin === "project" ? "gold" : "blue"}`}>
                {originName(q.origin)} · {difficultyName(q.difficulty)}
              </span>
            </div>
            <div className="question-text">{q.prompt}</div>
            <div className="options">
              {item.choices.map((choice, index) => {
                const isCorrect = choice.originalIndex === q.answer;
                const isSelected = item.selectedIndex === index;
                const resultClass = round.locked
                  ? isCorrect ? "correct" : isSelected ? "wrong" : ""
                  : "";
                return (
                  <button
                    className={`option-btn ${resultClass}`}
                    disabled={round.locked}
                    key={`${q.id}-${choice.originalIndex}`}
                    onClick={() => submitAnswer(index)}
                    type="button"
                  >
                    <span className="option-letter">{String.fromCharCode(65 + index)}</span>
                    <span>{choice.text}</span>
                  </button>
                );
              })}
            </div>
            {showExplanation && (
              <div className="explanation">
                <strong>{item.correct ? "Acerto confirmado." : "Ponto de atenção."}</strong>{" "}
                {q.explanation}
                {selectedOriginal !== null && q.optionExplanations[selectedOriginal] && (
                  <div className="small" style={{ marginTop: 6 }}>{q.optionExplanations[selectedOriginal]}</div>
                )}
              </div>
            )}
            {round.locked && (
              <div className="button-row" style={{ marginTop: 15 }}>
                <button className="btn primary" onClick={nextQuestion} type="button">
                  {round.index + 1 >= round.items.length ? "Ver resultado" : "Próxima questão →"}
                </button>
              </div>
            )}
            <p className="small muted" style={{ marginTop: 14 }}>
              Fonte: {q.source || "não informada"} · Situação: {q.status === "approved" ? "validada neste banco" : "pendente"}
            </p>
          </article>
        </div>
      </>
    );
  }

  function renderResult() {
    if (!result) return null;
    const errors = result.round.items.filter(item => item.correct === false);
    const simulations = state.campaignProgress[result.round.campaign].simulations.slice(-5);
    const average = simulations.length
      ? Math.round(simulations.reduce((sum, item) => sum + item.accuracy, 0) / simulations.length)
      : null;

    return (
      <>
        <div className="page-title-row"><div><div className="eyebrow">Relatório de batalha</div><h1>Rodada concluída</h1><p className="lead">{result.stoppedEarly ? "A sobrevivência terminou após o primeiro erro." : "Resultado registrado no histórico da campanha."}</p></div><span className="badge gold">+{result.xp} XP</span></div>
        <section className="grid grid-3">
          <StatCard label="Acertos" value={result.correct} detail={`de ${result.total} resposta(s)`} icon="◎" />
          <StatCard label="Erros" value={result.total - result.correct} detail="Erros da rodada para revisar" icon="↻" />
          <StatCard label="Precisão" value={`${percent(result.correct, result.total)}%`} detail="Resultado da rodada, não previsão de aprovação" icon="✦" />
        </section>
        {result.round.simulation && (
          <section className="card" style={{ marginTop: 15 }}>
            <h2>Modo Elite · evolução pessoal</h2>
            <p className="small muted">Sem estimativa de posição entre candidatos. A média usa somente seus simulados.</p>
            <div className="result-score">{average === null ? percent(result.correct, result.total) : average}%</div>
            <div className="small muted">{average === null ? "Resultado desta rodada" : `Média dos últimos ${simulations.length} simulados`}</div>
          </section>
        )}
        <section className="card" style={{ marginTop: 15 }}>
          <div className="section-head compact"><h2>Diagnóstico de cada erro</h2><span className="badge">{errors.length} para revisar</span></div>
          {errors.length ? errors.map(item => (
            <div className="record-row" key={item.question.id}>
              <div><div className="record-title">{item.question.topic}</div><div className="record-sub">{item.question.prompt}</div><div className="explanation">{item.question.explanation}</div></div>
              <span className="badge red">Revisar</span>
            </div>
          )) : <Info tone="success">Nenhum erro nesta rodada. Mantenha a prática variando assuntos e dificuldade.</Info>}
        </section>
        <div className="button-row" style={{ marginTop: 15 }}>
          <button className="btn primary" disabled={!errors.length} onClick={retryWrong} type="button">↻ Refazer as que errei</button>
          <button className="btn" onClick={restartRound} type="button">Recomeçar tudo</button>
          <button className="btn" onClick={() => { setResult(null); navigate("battle"); }} type="button">Voltar às batalhas</button>
        </div>
        <FooterNote />
      </>
    );
  }

  function renderReview() {
    const pending = state.reviews.filter(review => !review.done).sort((a, b) => a.due.localeCompare(b.due));
    const due = pending.filter(review => review.due <= todayISO());
    return (
      <>
        <div className="page-title-row"><div><div className="eyebrow">Repetição espaçada · histórico pessoal</div><h1>Revisão inteligente</h1><p className="lead">Os erros de questões das campanhas entram na fila de reforço.</p></div><span className="badge gold">{due.length} para hoje</span></div>
        <Info tone="info">Esta fila é local e não envia notificações. Um acerto em questão vencida amplia o próximo intervalo de revisão.</Info>
        <section className="card" style={{ marginTop: 15 }}>
          <div className="section-head compact"><h2>Fila de revisão</h2><button className="btn primary small-btn" disabled={!due.length} onClick={() => {
            const questions = due.map(review => state.questions.find(q => q.id === review.questionId)).filter((q): q is Question => Boolean(q));
            if (!questions.length) { notify("As questões vencidas não estão disponíveis no banco."); return; }
            startRound("teacher", questions);
          }} type="button">Treinar vencidas</button></div>
          {pending.length ? pending.map(review => {
            const question = state.questions.find(item => item.id === review.questionId);
            return (
              <div className="record-row" key={review.id}>
                <div><div className="record-title">{review.topic}</div><div className="record-sub">{question?.prompt || "Questão não encontrada no banco."}</div></div>
                <span className={`badge ${review.due <= todayISO() ? "gold" : "blue"}`}>{review.due <= todayISO() ? "Vencida" : `Em ${formatDate(review.due)}`}</span>
              </div>
            );
          }) : <div className="empty">Nenhuma revisão pendente. Erros em questões das campanhas criarão reforços.</div>}
        </section>
        <section className="grid grid-2" style={{ marginTop: 15 }}>
          <div className="card"><h3>Como funciona</h3><div className="check-list"><div className="check-line">1. Um erro registra questão e assunto.</div><div className="check-line">2. A primeira revisão fica prevista para o dia seguinte.</div><div className="check-line">3. Acertos em questão vencida ampliam o intervalo.</div><div className="check-line">4. O radar considera acertos recentes e volume de prática.</div></div></div>
          <div className="card"><h3>Concluir revisão manualmente</h3>{due.length ? due.map(review => (
            <div className="record-row" key={review.id}><span className="record-title">{review.topic}</span><button className="btn small-btn" onClick={() => game.markReviewDone(review.id)} type="button">Marcar concluída</button></div>
          )) : <div className="empty">Nenhuma revisão vencida.</div>}</div>
        </section>
        <FooterNote />
      </>
    );
  }

  function renderRadar() {
    const recent = realAttempts.slice(-20);
    const recentAccuracy = percent(recent.filter(attempt => attempt.correct).length, recent.length);
    const simulations = game.activeProgress.simulations.slice(-5);
    const average = simulations.length
      ? Math.round(simulations.reduce((sum, item) => sum + item.accuracy, 0) / simulations.length)
      : null;

    return (
      <>
        <div className="page-title-row"><div><div className="eyebrow">Diagnóstico com base nos seus dados</div><h1>Radar de aprovação</h1><p className="lead">Aponta assuntos para reforçar; não estima classificação oficial nem desempenho de outros candidatos.</p></div><span className="badge blue">{CAMPAIGN_NAMES[state.activeCampaign]}</span></div>
        <section className="grid grid-3">
          <StatCard label="Precisão nas últimas respostas" value={recent.length ? `${recentAccuracy}%` : "—"} detail={`${recent.length} resposta(s), máximo 20`} icon="◎" />
          <StatCard label="Assuntos monitorados" value={mastery.length} detail="Com respostas registradas" icon="◉" />
          <StatCard label="Média dos últimos simulados" value={average === null ? "—" : `${average}%`} detail={average === null ? "Ainda não há simulado registrado" : "Base pessoal"} icon="▤" />
        </section>
        <div className="section-head"><h2>Mapa de calor por assunto</h2><span className="badge">Confiança cresce com a prática</span></div>
        {mastery.length ? <section className="heatmap">{mastery.map(renderHeatItem)}</section> : <div className="empty">Responda questões cadastradas nesta campanha para ativar o radar.</div>}
        <section className="card" style={{ marginTop: 15 }}>
          <div className="section-head compact"><h2>Prioridade de treino</h2><span className="badge gold">Menor domínio primeiro</span></div>
          {mastery.length ? mastery.map((item, index) => (
            <div className="weekly-item" key={item.topic}>
              <div><strong className="small">{index + 1}. {item.topic}</strong><div className="record-sub">{item.rows.length} respostas recentes · {item.score}% de domínio estimado</div></div>
              <span className={`badge ${item.level === "Alto" ? "green" : item.level === "Intermediário" ? "gold" : "red"}`}>{item.level}</span>
            </div>
          )) : <p className="small muted">A prioridade será calculada quando houver respostas de questões da campanha.</p>}
        </section>
        <Info>Estimativa local: considera até 20 respostas recentes por assunto e reduz a confiança quando há poucas tentativas. Não é garantia de aprovação.</Info>
        <FooterNote />
      </>
    );
  }

  function renderHeatItem(item: { topic: string; score: number; level: string }) {
    const color = item.level === "Alto" ? "#55d6a1" : item.level === "Intermediário" ? "#edbd62" : "#f0696f";
    const className = item.level === "Alto" ? "state-high" : item.level === "Intermediário" ? "state-mid" : "state-low";
    return (
      <div className="heat-item" key={item.topic}>
        <div className="heat-top"><strong>{item.topic}</strong><span className={`heat-state ${className}`}>{item.level}</span></div>
        <div className="progress-line" style={{ marginTop: 9 }}><span style={{ width: `${item.score}%`, background: color }} /></div>
        <div className="record-sub">{item.score}% de domínio estimado</div>
      </div>
    );
  }

  function renderLibrary() {
    return (
      <>
        <div className="page-title-row"><div><div className="eyebrow">Materiais vinculados às campanhas</div><h1>Biblioteca de campo</h1><p className="lead">Organize referências, anotações e rascunhos pessoais neste aparelho.</p></div></div>
        <section className="grid grid-2">
          <form className="card" onSubmit={saveNote}>
            <h2>Adicionar anotação</h2>
            <div className="form-grid">
              <div className="field"><label>Título</label><input name="title" maxLength={90} required placeholder="Ex.: Dúvida sobre um tópico" /></div>
              <div className="field"><label>Campanha</label><select name="campaign"><option value="tecnico">Técnico Legislativo</option><option value="analista">Analista Legislativo – TI</option><option value="geral">Material geral</option></select></div>
              <div className="field full"><label>Fonte ou referência informada</label><input name="source" maxLength={180} placeholder="Documento, página ou link" /></div>
              <div className="field full"><label>Anotação</label><textarea name="body" maxLength={5000} required placeholder="Registre o conteúdo e suas dúvidas." /></div>
            </div>
            <button className="btn primary" style={{ marginTop: 12 }} type="submit">Salvar anotação</button>
          </form>
          <form className="card" onSubmit={saveEssay}>
            <h2>Rascunho de redação</h2>
            <p className="small muted">O edital deve confirmar se há redação e quais critérios se aplicam. Este recurso salva rascunhos pessoais, sem atribuir nota oficial.</p>
            <div className="field"><label>Tema ou proposta</label><input name="title" maxLength={120} placeholder="Registre o tema utilizado" /></div>
            <div className="field" style={{ marginTop: 10 }}><label>Seu texto</label><textarea name="text" maxLength={15000} required style={{ minHeight: 125 }} placeholder="Escreva o rascunho." /></div>
            <button className="btn" style={{ marginTop: 12 }} type="submit">Salvar rascunho</button>
          </form>
        </section>
        <div className="section-head"><h2>Anotações salvas</h2><span className="badge">{state.notes.length}</span></div>
        {state.notes.length ? <section className="grid grid-2">{[...state.notes].reverse().map(note => (
          <article className="card flat" key={note.id}>
            <div className="campaign-top"><span className="badge blue">{CAMPAIGN_NAMES[note.campaign]}</span><button className="btn danger small-btn" onClick={() => game.deleteNote(note.id)} type="button">Excluir</button></div>
            <h3 style={{ marginTop: 12 }}>{note.title}</h3><p className="small muted">{note.source || "Fonte não informada"} · {formatDate(note.date)}</p><div className="small note-body">{note.body}</div>
          </article>
        ))}</section> : <div className="empty">Suas anotações aparecerão aqui.</div>}
        <div className="section-head"><h2>Rascunhos</h2><span className="badge">{state.essays.length}</span></div>
        {state.essays.length ? <section className="grid grid-2">{[...state.essays].reverse().map(essay => (
          <article className="card flat" key={essay.id}>
            <div className="campaign-top"><h3>{essay.title}</h3><button className="btn danger small-btn" onClick={() => game.deleteEssay(essay.id)} type="button">Excluir</button></div>
            <p className="small muted">{formatDate(essay.date)} · sem nota oficial</p><div className="small note-body">{essay.text}</div>
          </article>
        ))}</section> : <div className="empty">Nenhum rascunho salvo.</div>}
        <FooterNote />
      </>
    );
  }

  function renderAdmin() {
    const questions = [...state.questions].reverse();
    const totalApproved = state.questions.filter(question => question.status === "approved").length;
    const totalPending = state.questions.length - totalApproved;

    return (
      <>
        <div className="page-title-row"><div><div className="eyebrow">Gestão local do banco</div><h1>Banco e administração</h1><p className="lead">Cadastre e valide questões. O banco desta tela fica neste navegador.</p></div></div>
        <Info>Não marque uma questão como oficial sem fonte identificável. Questões autorais e geradas por IA entram pendentes de revisão.</Info>
        <section className="grid grid-3" style={{ marginTop: 15 }}>
          <StatCard label="Questões cadastradas" value={state.questions.length} detail="Inclui as demonstrativas" icon="▤" />
          <StatCard label="Disponíveis para batalha" value={totalApproved} detail="Validadas neste banco local" icon="⚔" />
          <StatCard label="Aguardando revisão" value={totalPending} detail="Não entram nas batalhas" icon="↻" />
        </section>

        <section className="card" style={{ marginTop: 15 }}>
          <div className="section-head compact"><h2>Cadastrar questão manualmente</h2><span className="badge gold">Revisão antes de liberar</span></div>
          <form onSubmit={saveQuestion}>
            <div className="form-grid">
              <div className="field"><label>Campanha</label><select name="campaign"><option value="tecnico">Técnico Legislativo</option><option value="analista">Analista Legislativo – TI</option></select></div>
              <div className="field"><label>Disciplina, assunto ou tópico do edital</label><input name="topic" maxLength={120} required placeholder="Informe o tópico conforme a fonte" /></div>
              <div className="field full"><label>Enunciado</label><textarea name="prompt" maxLength={3000} required /></div>
              <div className="field"><label>Alternativas, uma por linha (2 a 5)</label><textarea name="options" required placeholder={"Alternativa A\nAlternativa B\nAlternativa C\nAlternativa D\nAlternativa E"} /></div>
              <div className="field"><label>Alternativa correta</label><select name="answer"><option value="0">1ª alternativa</option><option value="1">2ª alternativa</option><option value="2">3ª alternativa</option><option value="3">4ª alternativa</option><option value="4">5ª alternativa</option></select></div>
              <div className="field"><label>Dificuldade</label><select name="difficulty"><option value="facil">Fácil</option><option value="normal">Intermediária</option><option value="dificil">Difícil</option><option value="especialista">Especialista</option></select></div>
              <div className="field"><label>Origem</label><select name="origin"><option value="authorial">Autoral</option><option value="official">Questão oficial de prova</option></select></div>
              <div className="field full"><label>Fonte, banca, prova, ano ou referência normativa</label><input name="source" maxLength={250} required placeholder="Informe uma referência real; não invente dados." /></div>
              <div className="field full"><label>Gabarito comentado</label><textarea name="explanation" maxLength={2500} required placeholder="Explique o raciocínio e, se possível, as alternativas incorretas." /></div>
            </div>
            <button className="btn primary" style={{ marginTop: 12 }} type="submit">Salvar como pendente</button>
          </form>
        </section>

        <section className="card" style={{ marginTop: 15 }}>
          <div className="section-head compact"><h2>Gerar questão autoral com IA</h2><span className="badge blue">Edge Function protegida</span></div>
          {!supabaseConfigured ? <Info tone="info">Configure o Supabase e entre em uma conta para habilitar a geração segura. O modo local e o cadastro manual continuam disponíveis.</Info> : null}
          <form onSubmit={generateQuestion}>
            <div className="form-grid">
              <div className="field"><label>Campanha</label><select name="campaign"><option value="tecnico">Técnico Legislativo</option><option value="analista">Analista Legislativo – TI</option></select></div>
              <div className="field"><label>Tópico</label><input name="topic" required maxLength={120} placeholder="Tópico conforme o edital" /></div>
              <div className="field full"><label>Trecho programático do edital</label><textarea ref={syllabusRef} required maxLength={6000} placeholder="Cole o conteúdo programático fornecido pela fonte oficial." /></div>
              <div className="field full"><label>Referências fornecidas (opcional)</label><input ref={referenceRef} maxLength={1000} placeholder="Cole referências reais; a IA não deve inventar outras." /></div>
            </div>
            <button className="btn" disabled={busyAI || !supabaseConfigured} style={{ marginTop: 12 }} type="submit">{busyAI ? "Gerando…" : "Gerar questão pendente"}</button>
          </form>
        </section>

        <section className="card" style={{ marginTop: 15 }}>
          <h2>Importar lote JSON</h2>
          <p className="small muted">Cole um array com campaign, topic, prompt, options, answer, explanation, difficulty, origin e source. Os itens importados ficam pendentes.</p>
          <BulkQuestionImport onImport={(drafts) => {
            for (const draft of drafts) game.addQuestion(draft);
            notify(`${drafts.length} questão(ões) importada(s) como pendentes.`);
          }} />
        </section>

        <div className="section-head"><h2>Questões cadastradas</h2><span className="badge">{state.questions.length} itens</span></div>
        <div className="card flat" style={{ padding: 0 }}>
          <div className="table-wrap">
            <table><thead><tr><th>Assunto e enunciado</th><th>Campanha</th><th>Origem / fonte</th><th>Estado</th><th>Ações</th></tr></thead>
              <tbody>
                {questions.map(question => (
                  <tr key={question.id}>
                    <td><strong>{question.topic || "Sem assunto"}</strong><br /><span className="muted">{question.prompt.slice(0, 115)}{question.prompt.length > 115 ? "…" : ""}</span></td>
                    <td>{CAMPAIGN_NAMES[question.campaign]}</td>
                    <td>{originName(question.origin)}<br /><span className="muted">{question.source || "Fonte não informada"}</span></td>
                    <td><span className={`badge ${question.status === "approved" ? "green" : "gold"}`}>{question.status === "approved" ? "Validada" : "Pendente"}</span></td>
                    <td><div className="button-row"><button className="btn small-btn" onClick={() => toggleQuestion(question)} type="button">{question.status === "approved" ? "Retirar validação" : "Validar"}</button><button className="btn danger small-btn" onClick={() => {
                      if (window.confirm("Excluir esta questão e revisões associadas?")) game.deleteQuestion(question.id);
                    }} type="button">Excluir</button></div></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        <FooterNote />
      </>
    );
  }

  function renderSettings() {
    const profile = state.user.name;
    return (
      <>
        <div className="page-title-row"><div><div className="eyebrow">Preferências e portabilidade</div><h1>Dados e configurações</h1><p className="lead">Os dados do modo local ficam neste navegador.</p></div></div>
        {!game.storageAvailable && <Info tone="danger">O navegador não permitiu gravar os dados locais. Exporte o que estiver disponível antes de sair.</Info>}
        <section className="grid grid-2">
          <div className="card">
            <h2>Perfil do jogador</h2>
            <form onSubmit={event => {
              event.preventDefault();
              const value = String(new FormData(event.currentTarget).get("name") || "").trim();
              if (!value) { notify("Informe um nome."); return; }
              game.setUserName(value);
              notify("Perfil atualizado.");
            }}>
              <div className="field"><label>Nome exibido</label><input name="name" defaultValue={profile} maxLength={50} required /></div>
              <button className="btn primary" style={{ marginTop: 11 }} type="submit">Salvar perfil</button>
            </form>
            <Info tone="info">As campanhas mantêm XP e estatísticas separadas.</Info>
          </div>
          <div className="card">
            <h2>Exportar e importar</h2>
            <p className="small muted">Exporta banco, progresso, revisões, anotações e rascunhos em JSON. Importar substitui os dados atuais após confirmação.</p>
            <div className="button-row">
              <button className="btn primary" onClick={exportData} type="button">Exportar dados</button>
              <label className={`btn ${importBusy ? "disabled" : ""}`}>Importar dados<input type="file" accept=".json,application/json" hidden disabled={importBusy} onChange={importData} /></label>
            </div>
          </div>
          <div className="card">
            <h2>Conta Supabase</h2>
            {!supabaseConfigured ? <Info tone="info">Supabase não configurado. O jogo permanece em modo local.</Info> : session ? (
              <>
                <p className="small muted">Sessão autenticada: {session.user.email}</p>
                <button className="btn" onClick={() => void deleteAccountSession()} type="button">Encerrar sessão</button>
              </>
            ) : (
              <form onSubmit={authenticate}>
                <p className="small muted">{signUp ? "Crie uma conta no projeto Supabase." : "Entre para autenticar chamadas às funções protegidas."}</p>
                <div className="field"><label>E-mail</label><input name="email" type="email" required autoComplete="email" /></div>
                <div className="field" style={{ marginTop: 10 }}><label>Senha</label><input name="password" type="password" minLength={8} required autoComplete={signUp ? "new-password" : "current-password"} /></div>
                <div className="button-row" style={{ marginTop: 12 }}><button className="btn primary" disabled={authBusy} type="submit">{authBusy ? "Aguarde…" : signUp ? "Criar conta" : "Entrar"}</button><button className="btn" onClick={() => setSignUp(value => !value)} type="button">{signUp ? "Já tenho conta" : "Criar conta"}</button></div>
              </form>
            )}
            {authMessage && <p className="small muted" style={{ marginTop: 10 }}>{authMessage}</p>}
            {session && (
              <Info tone={game.cloudStatus === "error" ? "danger" : game.cloudStatus === "synced" ? "success" : "info"}>
                {game.cloudStatus === "synced" && "Dados sincronizados com o Supabase."}
                {game.cloudStatus === "connecting" && "Carregando os dados da sua conta Supabase..."}
                {game.cloudStatus === "syncing" && "Salvando alterações no banco online..."}
                {game.cloudStatus === "error" && `A sincronização precisa de atenção. ${game.cloudError}`}
              </Info>
            )}
          </div>
          <div className="card">
            <h2>Fidelidade ao edital</h2>
            <p className="small muted">O edital e as retificações devem orientar disciplinas, pesos, quantidade de questões, tempo e critérios de aprovação. Esses documentos não foram anexados.</p>
            <button className="btn" onClick={() => navigate("admin")} type="button">Abrir banco de questões</button>
          </div>
          <div className="card">
            <h2>Limpar dados</h2>
            <p className="small muted">A ação apaga progresso, questões, respostas, anotações e rascunhos locais.</p>
            <button className="btn danger" onClick={() => {
              if (window.confirm("Apagar todos os dados locais?")) {
                game.resetAll();
                setResult(null);
                setRound(null);
                notify("Dados locais reiniciados.");
              }
            }} type="button">Apagar todos os dados locais</button>
          </div>
        </section>
        <FooterNote />
      </>
    );
  }

  function renderContent() {
    switch (page) {
      case "dashboard": return renderDashboard();
      case "campaigns": return renderCampaigns();
      case "battle": return renderBattle();
      case "review": return renderReview();
      case "radar": return renderRadar();
      case "library": return renderLibrary();
      case "admin": return renderAdmin();
      case "settings": return renderSettings();
      default: return renderDashboard();
    }
  }

  return (
    <div className="app-shell">
      <Sidebar page={page} onNavigate={navigate} />
      <main className="app-main">
        <header className="topbar">
          <div className="crumb">CUIABÁ LEGACY / {PAGE_NAMES[page]}</div>
          <div className="top-right">
            <div className="status-pill"><span className="status-dot" />{!supabaseConfigured ? "Dados locais neste aparelho" : !session ? "Supabase pronto · entre para sincronizar" : game.cloudStatus === "synced" ? "Banco online sincronizado" : game.cloudStatus === "syncing" ? "Sincronizando banco online..." : game.cloudStatus === "error" ? "Erro ao sincronizar" : "Conectando ao banco online..."}</div>
            <button className="campaign-switch" onClick={changeCampaign} type="button">Campanha: {CAMPAIGN_NAMES[state.activeCampaign]}</button>
            <div className="user-pill"><span className="avatar">{(state.user.name || "J").charAt(0).toUpperCase()}</span><span className="user-name">{state.user.name}</span></div>
          </div>
        </header>
        <div className="page">{renderContent()}</div>
      </main>
      {toast && <div className="toast" role="status" aria-live="polite">{toast}</div>}
    </div>
  );
}

function BulkQuestionImport({ onImport }: { onImport: (drafts: QuestionDraft[]) => void }) {
  const [value, setValue] = useState("");
  const [error, setError] = useState("");

  function parseImport() {
    setError("");
    try {
      const parsed = JSON.parse(value) as Array<Record<string, unknown>>;
      if (!Array.isArray(parsed) || parsed.length === 0) throw new Error("O JSON deve ser um array não vazio.");

      const drafts: QuestionDraft[] = parsed.map((item, index) => {
        const options = Array.isArray(item.options) ? item.options.map(String) : [];
        const answer = Number(item.answer);
        if (
          !["tecnico", "analista"].includes(String(item.campaign)) ||
          !String(item.topic || "").trim() ||
          !String(item.prompt || "").trim() ||
          options.length < 2 ||
          options.length > 5 ||
          !Number.isInteger(answer) ||
          answer < 0 ||
          answer >= options.length ||
          !String(item.explanation || "").trim() ||
          !String(item.source || "").trim()
        ) {
          throw new Error(`A questão ${index + 1} está incompleta ou inválida.`);
        }

        const difficulty = ["facil", "normal", "dificil", "especialista"].includes(String(item.difficulty))
          ? String(item.difficulty) as Difficulty
          : "normal";

        return {
          campaign: String(item.campaign) as CampaignId,
          topic: String(item.topic).trim(),
          prompt: String(item.prompt).trim(),
          options,
          answer,
          explanation: String(item.explanation).trim(),
          optionExplanations: options.map((_, optionIndex) =>
            optionIndex === answer ? "Resposta correta." : "Revise a justificativa desta alternativa."
          ),
          difficulty,
          origin: item.origin === "official" ? "official" : "authorial",
          source: String(item.source).trim(),
          status: "pending"
        };
      });

      onImport(drafts);
      setValue("");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "JSON inválido.");
    }
  }

  return (
    <>
      <textarea value={value} onChange={event => setValue(event.target.value)} placeholder='[{"campaign":"tecnico","topic":"...","prompt":"...","options":["A","B"],"answer":0,"explanation":"...","difficulty":"normal","origin":"authorial","source":"..."}]' />
      {error && <div className="notice danger" style={{ marginTop: 8 }}>{error}</div>}
      <button className="btn" style={{ marginTop: 10 }} onClick={parseImport} type="button">Validar e importar JSON</button>
    </>
  );
}

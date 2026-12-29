import type { Question } from "../types";

export const DEMO_QUESTIONS: Question[] = [
  {
    id: "briefing-01",
    campaign: "geral",
    topic: "Fidelidade ao edital",
    prompt: "Segundo o roteiro do projeto, qual documento deve ser a referência máxima para configurar disciplinas, tópicos e regras da prova?",
    options: [
      "Uma lista padrão de matérias comuns em concursos",
      "O edital oficial e suas retificações",
      "A preferência individual do candidato",
      "Uma seleção automática da plataforma",
      "O conteúdo mais frequente em provas de outros órgãos"
    ],
    answer: 1,
    explanation: "O briefing define o edital e suas retificações como autoridade máxima. A plataforma não deve acrescentar matérias nem inventar a distribuição da prova.",
    optionExplanations: [
      "O briefing proíbe acrescentar matérias apenas por serem comuns em concursos.",
      "Correta: o edital e suas retificações orientam a configuração.",
      "Preferências não substituem o documento oficial.",
      "A configuração precisa respeitar o programa oficial.",
      "Provas de outros órgãos não substituem o edital."
    ],
    difficulty: "normal",
    origin: "project",
    source: "Briefing recebido, seção 16: Fidelidade ao edital",
    status: "approved"
  },
  {
    id: "briefing-02",
    campaign: "geral",
    topic: "Origem das questões",
    prompt: "Como uma questão inédita criada por inteligência artificial deve ser apresentada ao candidato?",
    options: [
      "Como questão oficial da Selecon",
      "Como questão de prova anterior sem indicar o ano",
      "Como questão autoral, com fundamentação e validação",
      "Como questão sem gabarito comentado",
      "Como questão real se tiver cinco alternativas"
    ],
    answer: 2,
    explanation: "O projeto determina que questões geradas por IA sejam identificadas como autorais e passem por validação, com gabarito comentado e referências pertinentes.",
    optionExplanations: [
      "Não se pode atribuir origem oficial a uma questão criada.",
      "Não se pode inventar nem omitir a origem para sugerir autenticidade.",
      "Correta: autoria, fundamentação e validação devem ficar claras.",
      "O briefing exige resposta comentada e controle de qualidade.",
      "O formato das alternativas não transforma uma questão autoral em oficial."
    ],
    difficulty: "normal",
    origin: "project",
    source: "Briefing recebido, seções 5 e 6: Motor de questões e Inteligência artificial",
    status: "approved"
  },
  {
    id: "briefing-03",
    campaign: "geral",
    topic: "Adaptação ao erro",
    prompt: "No fluxo adaptativo descrito no briefing, o que deve acontecer depois que o candidato erra uma questão?",
    options: [
      "Repetir imediatamente a mesma questão até acertar",
      "Registrar o assunto, explicar a falha, propor reforço e programar revisão",
      "Retirar o assunto da campanha",
      "Aumentar XP sem alterar o plano de estudo",
      "Exibir uma classificação real de outros candidatos"
    ],
    answer: 1,
    explanation: "O fluxo registra o erro e o conteúdo específico, explica a regra, apresenta reforço, agenda revisão e acompanha o desempenho antes de considerar o assunto dominado.",
    optionExplanations: [
      "O briefing propõe reforço e revisão, não repetição mecânica.",
      "Correta: esse é o ciclo adaptativo definido no projeto.",
      "O objetivo é recuperar e fortalecer o conteúdo.",
      "O erro deve influenciar as próximas recomendações.",
      "O sistema não deve inventar dados ou classificação de terceiros."
    ],
    difficulty: "dificil",
    origin: "project",
    source: "Briefing recebido, seções 1 e 9: Inteligência adaptativa",
    status: "approved"
  },
  {
    id: "briefing-04",
    campaign: "geral",
    topic: "Pontuação e desempenho",
    prompt: "De acordo com a tabela de pontuação proposta, quantos XP vale um acerto normal?",
    options: ["5 XP", "10 XP", "15 XP", "25 XP", "50 XP"],
    answer: 1,
    explanation: "A tabela do briefing atribui 10 XP ao acerto normal. A pontuação deve ser mostrada separadamente dos indicadores reais de desempenho.",
    optionExplanations: [
      "Esse valor não está indicado para um acerto normal.",
      "Correta: acerto normal vale 10 XP.",
      "15 XP é a recompensa indicada para recuperar questão errada.",
      "25 XP é a recompensa indicada para acerto difícil.",
      "50 XP é a recompensa indicada por concluir um simulado."
    ],
    difficulty: "facil",
    origin: "project",
    source: "Briefing recebido, seção 1: Sistema de pontuação",
    status: "approved"
  },
  {
    id: "briefing-05",
    campaign: "geral",
    topic: "Classificação e honestidade",
    prompt: "Sem dados públicos identificados e com origem informada, qual apresentação respeita o briefing?",
    options: [
      "Inventar concorrentes para tornar o ranking mais imersivo",
      "Mostrar classificação real estimada sem explicar a fonte",
      "Acompanhar a evolução do próprio candidato sem inventar dados de terceiros",
      "Garantir aprovação com base no XP acumulado",
      "Ocultar o percentual de acertos para priorizar medalhas"
    ],
    answer: 2,
    explanation: "O briefing proíbe inventar concorrentes, notas de terceiros ou classificação real. A plataforma pode acompanhar a evolução do próprio candidato com transparência.",
    optionExplanations: [
      "O briefing proíbe inventar concorrentes.",
      "Dados públicos precisam ser identificados e ter origem.",
      "Correta: o histórico individual pode ser mostrado sem fabricar um ranking.",
      "XP é gamificação, não garantia de aprovação.",
      "O painel deve preservar indicadores reais de desempenho."
    ],
    difficulty: "dificil",
    origin: "project",
    source: "Briefing recebido, seções 8 e 10: Progressão e Simulador de classificação",
    status: "approved"
  }
];

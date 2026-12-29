# CUIABÁ LEGACY — Operação Aprovação

MVP responsivo de treinamento para as campanhas Técnico Legislativo e Analista Legislativo – TI. Inclui dashboard, batalhas, XP, revisões, radar de domínio, biblioteca, cadastro de questões, importação/exportação e estrutura inicial para Supabase e geração segura de questões autorais.

## Estrutura

```text
cuiaba-legacy/
├── .env.example
├── index.html
├── package.json
├── postcss.config.js
├── tailwind.config.js
├── tsconfig.json
├── vite.config.ts
├── src/
│   ├── App.tsx
│   ├── index.css
│   ├── main.tsx
│   ├── types.ts
│   ├── components/
│   │   ├── Sidebar.tsx
│   │   └── StatCard.tsx
│   ├── data/
│   │   └── demoQuestions.ts
│   ├── hooks/
│   │   └── useGame.ts
│   └── lib/
│       ├── ai.ts
│       └── supabase.ts
└── supabase/
    ├── config.toml
    ├── functions/
    │   └── generate-question/
    │       └── index.ts
    └── migrations/
        └── 202612290001_initial.sql
```

## Executar localmente

Requisitos: Node.js 20 ou superior e npm.

```bash
npm install
npm run dev
```

Abra o endereço local mostrado pelo Vite. Sem configuração do Supabase, o jogo funciona em modo local e salva os dados no navegador. As questões demonstrativas são baseadas somente no briefing recebido e não são questões oficiais do concurso.

## Configurar Supabase

1. Crie um projeto Supabase.
2. Copie `.env.example` para `.env.local` e preencha a URL e a chave pública do projeto.
3. Aplique a migração SQL em `supabase/migrations/202612290001_initial.sql`.
4. Publique a função de geração:
   ```bash
   npx supabase login
   npx supabase link --project-ref SEU_PROJECT_REF
   npx supabase functions deploy generate-question
   ```
5. Configure os segredos da Edge Function:
   ```bash
   npx supabase secrets set OPENAI_API_KEY=SUA_CHAVE
   npx supabase secrets set AI_MODEL=MODELO_COMPATIVEL
   ```
6. Reinicie o Vite depois de alterar variáveis de ambiente.

A função de IA exige sessão autenticada no Supabase, usa segredo exclusivamente no backend e devolve uma questão autoral pendente de validação. Ela exige trecho programático fornecido pelo usuário e não deve inventar referência normativa ou afirmar que uma questão é oficial.

## Conteúdo e edital

O edital 001/2026-CMC e suas retificações não foram fornecidos junto ao pedido. Por isso, o app não preencheu disciplinas, pesos, duração, distribuição ou critérios de aprovação. Cadastre esses dados a partir do documento oficial antes de usar a plataforma como simulador fiel da prova.

## Dados e limitações

- O modo local grava os dados no navegador do aparelho. Use a tela Dados e configurações para exportar ou importar um JSON.
- A estrutura SQL oferece tabelas e políticas iniciais para Supabase. A sincronização completa das estatísticas locais com o banco não está ativada nesta versão.
- A geração por IA está protegida por Edge Function; exige Supabase configurado, usuário autenticado e segredos definidos.
- A comparação do Modo Elite usa somente os simulados do próprio usuário. Não calcula classificação oficial nem inventa dados de concorrentes.
- As notas estimadas de redação e as avaliações automáticas não substituem critérios ou correção oficial.

## Scripts

- `npm run dev`: servidor de desenvolvimento.
- `npm run build`: gera a versão de produção.
- `npm run preview`: prévia local da versão de produção.

import Anthropic from '@anthropic-ai/sdk';
import {
  findUserByPhone,
  getUsersByRole,
  getAllCollabs,
  getTasksForUser,
  getTodayLogs,
  getTemplatesByCargo,
  getAllTemplates,
  getAllRotinas,
  formatTaskList,
  formatTemplateList,
  type TaskUser,
} from './firebase-task-service';
import { generateSchedulePdf } from './schedule-pdf';

const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

const TODAY = () => {
  const brt = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo' }).format(new Date());
  return brt; // YYYY-MM-DD
};

const CURRENT_MONTH = () => TODAY().slice(0, 7);

// ── Intent types ──────────────────────────────────────────────

type Intent =
  | { type: 'MY_TASKS' }
  | { type: 'TEAM_TASKS'; cargo: string }
  | { type: 'TEAM_SCHEDULE_PDF'; cargo: string; month: string }
  | { type: 'WHO_IS_WORKING'; cargo?: string }
  | { type: 'ROTINA_INFO'; cargo: string }
  | { type: 'GENERAL_ANSWER'; text: string }
  | { type: 'UNKNOWN' };

// ── Claude: classifica intenção + extrai parâmetros ───────────

async function classifyIntent(message: string, user: TaskUser): Promise<Intent> {
  const systemPrompt = `Você é um assistente do Nação Club (academia/esporte em Brasília).
Classifique a intenção da mensagem do funcionário e extraia parâmetros.
Mês atual: ${CURRENT_MONTH()}. Hoje: ${TODAY()}.
Usuário: ${user.name}, cargo: ${user.cargo ?? 'não definido'}, role: ${user.role}.

Responda SOMENTE com JSON válido, sem markdown, neste formato:
{
  "type": "MY_TASKS" | "TEAM_TASKS" | "TEAM_SCHEDULE_PDF" | "WHO_IS_WORKING" | "ROTINA_INFO" | "GENERAL_ANSWER" | "UNKNOWN",
  "cargo": "nome do cargo se mencionado",
  "month": "YYYY-MM se um mês específico for mencionado, senão mês atual",
  "text": "resposta direta se type=GENERAL_ANSWER"
}

Regras:
- MY_TASKS: usuário quer ver suas próprias tarefas de hoje
- TEAM_TASKS: líder quer ver tarefas da equipe/cargo
- TEAM_SCHEDULE_PDF: alguém pede escala de um cargo em PDF ou por mês
- WHO_IS_WORKING: quem está escalado / quem trabalha hoje ou num dia
- ROTINA_INFO: quais são as tarefas de uma rotina/cargo
- GENERAL_ANSWER: pergunta que você consegue responder diretamente (horários gerais, dúvidas simples)
- UNKNOWN: não conseguiu entender`;

  const response = await anthropic.messages.create({
    model: 'claude-sonnet-4-6',
    max_tokens: 300,
    system: systemPrompt,
    messages: [{ role: 'user', content: message }],
  });

  try {
    const raw = (response.content[0] as { type: string; text: string }).text.trim();
    return JSON.parse(raw) as Intent;
  } catch {
    return { type: 'UNKNOWN' };
  }
}

// ── Claude: gera resposta final em português ──────────────────

async function generateResponse(message: string, user: TaskUser, context: string): Promise<string> {
  const response = await anthropic.messages.create({
    model: 'claude-sonnet-4-6',
    max_tokens: 600,
    system: `Você é o Nação Tech, assistente oficial do Nação Club (academia premium em Brasília).
Responda em português, de forma direta e profissional. Use emojis com moderação.
Hoje é ${TODAY()}. Usuário atual: ${user.name} (${user.cargo ?? user.role}).
Nunca mencione "Firebase", "banco de dados" ou termos técnicos. Seja natural.
Se não souber algo, diga que vai verificar.`,
    messages: [
      {
        role: 'user',
        content: `Pergunta do funcionário: "${message}"\n\nDados disponíveis:\n${context}`,
      },
    ],
  });

  return (response.content[0] as { type: string; text: string }).text.trim();
}

// ── Resposta principal ────────────────────────────────────────

export type BotResult =
  | { type: 'text'; text: string }
  | { type: 'text_and_pdf'; text: string; pdf: Buffer; pdfName: string };

export async function handleWhatsAppMessage(
  phone: string,
  message: string,
): Promise<BotResult> {
  // 1. Identifica usuário pelo telefone
  const user = await findUserByPhone(phone);
  if (!user) {
    return {
      type: 'text',
      text: `👋 Olá! Seu número (${phone}) não está cadastrado no sistema.\n\nPeça ao gestor para adicionar seu telefone no Nação Task.`,
    };
  }

  // 2. Classifica intenção
  const intent = await classifyIntent(message, user);

  // 3. Busca dados e gera resposta
  switch (intent.type) {
    case 'MY_TASKS': {
      const tasks = await getTasksForUser(user.id);
      const logs = await getTodayLogs(user.id, TODAY());
      const context = `Tarefas de ${user.name} hoje (${TODAY()}):\n${formatTaskList(tasks, logs)}`;
      const text = await generateResponse(message, user, context);
      return { type: 'text', text };
    }

    case 'TEAM_TASKS': {
      const cargo = intent.cargo ?? user.cargo ?? '';
      const members = await getUsersByRole(cargo);
      let context = `Equipe ${cargo}: ${members.map(m => m.name).join(', ')}\n\n`;
      for (const m of members.slice(0, 5)) {
        const tasks = await getTasksForUser(m.id);
        const logs = await getTodayLogs(m.id, TODAY());
        context += `\n--- ${m.name} ---\n${formatTaskList(tasks, logs)}\n`;
      }
      const text = await generateResponse(message, user, context);
      return { type: 'text', text };
    }

    case 'TEAM_SCHEDULE_PDF': {
      const cargo = intent.cargo ?? user.cargo ?? '';
      const month = intent.month ?? CURRENT_MONTH();
      const [members, templates, rotinas] = await Promise.all([
        getUsersByRole(cargo),
        getTemplatesByCargo(cargo),
        getAllRotinas(),
      ]);
      const rotina = rotinas.find(r => r.cargo === cargo);
      const pdf = await generateSchedulePdf({ cargo, month, members, templates, rotina });
      const monthParts = month.split('-');
      const y = monthParts[0] ?? '2024';
      const m = monthParts[1] ?? '01';
      const pdfName = `escala-${cargo.toLowerCase().replace(/\s+/g, '-')}-${m}-${y}.pdf`;
      const context = `PDF gerado: escala de ${cargo} para ${month} com ${members.length} membros e ${templates.length} tarefas.`;
      const text = await generateResponse(message, user, context);
      return { type: 'text_and_pdf', text, pdf, pdfName };
    }

    case 'WHO_IS_WORKING': {
      const cargo = intent.cargo;
      const members = cargo ? await getUsersByRole(cargo) : await getAllCollabs();
      const context = `Funcionários ${cargo ? `do cargo ${cargo}` : 'em geral'} cadastrados:\n${
        members.map(m => `• ${m.name} — ${m.cargo ?? 'cargo não definido'} (rotina: ${m.currentRotina ?? 'nenhuma'})`).join('\n')
      }`;
      const text = await generateResponse(message, user, context);
      return { type: 'text', text };
    }

    case 'ROTINA_INFO': {
      const cargo = intent.cargo ?? user.cargo ?? '';
      const templates = await getTemplatesByCargo(cargo);
      const context = `Tarefas da rotina ${cargo}:\n${formatTemplateList(templates)}`;
      const text = await generateResponse(message, user, context);
      return { type: 'text', text };
    }

    case 'GENERAL_ANSWER': {
      return { type: 'text', text: (intent as { type: string; text: string }).text ?? 'Não entendi. Pode reformular?' };
    }

    default: {
      // Busca contexto geral e tenta responder
      const tasks = await getTasksForUser(user.id);
      const logs = await getTodayLogs(user.id, TODAY());
      const context = `Usuário: ${user.name}, cargo: ${user.cargo}.\nTarefas hoje:\n${formatTaskList(tasks, logs)}`;
      const text = await generateResponse(message, user, context);
      return { type: 'text', text };
    }
  }
}

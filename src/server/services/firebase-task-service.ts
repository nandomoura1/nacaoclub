import { getFirestore } from '@/lib/firebase-admin';

export type TaskUser = {
  id: string;
  name: string;
  email: string;
  phone?: string;
  role: string;
  cargo?: string;
  shift?: string;
  currentRotina?: string;
};

export type Task = {
  id: string;
  title: string;
  type: string;
  assignTo: string;
  scheduledTime?: string;
  weekDays?: string[];
  points?: number;
  active?: boolean;
};

export type TaskLog = {
  id: string;
  taskId: string;
  collabId: string;
  date: string;
  time?: string;
  points?: number;
  done: boolean;
  validated?: boolean;
};

export type Template = {
  id: string;
  cargo: string;
  title: string;
  type: string;
  scheduledTime?: string;
  weekDays?: string[];
  points?: number;
  isCheckIn?: boolean;
};

export type Rotina = {
  id: string;
  cargo: string;
  startTime?: string;
  endTime?: string;
};

const WEEKDAY_PT: Record<string, string> = {
  sun: 'Dom', mon: 'Seg', tue: 'Ter', wed: 'Qua',
  thu: 'Qui', fri: 'Sex', sat: 'Sáb',
};

export function weekdayPt(key: string) {
  return WEEKDAY_PT[key] ?? key;
}

// ── Usuário ───────────────────────────────────────────────────

export async function findUserByPhone(phone: string): Promise<TaskUser | null> {
  const db = getFirestore();
  // Tenta com e sem DDI 55
  const phones = [phone, phone.replace(/^55/, ''), `55${phone}`];
  for (const p of [...new Set(phones)]) {
    const snap = await db.collection('users').where('phone', '==', p).limit(1).get();
    if (!snap.empty) {
      const doc = snap.docs[0];
      if (doc) return { id: doc.id, ...doc.data() } as TaskUser;
    }
  }
  return null;
}

export async function getUsersByRole(cargo: string): Promise<TaskUser[]> {
  const db = getFirestore();
  const snap = await db.collection('users')
    .where('cargo', '==', cargo)
    .where('role', 'in', ['colaborador', 'gestor_colaborador'])
    .get();
  return snap.docs.map(d => ({ id: d.id, ...d.data() }) as TaskUser);
}

export async function getAllCollabs(): Promise<TaskUser[]> {
  const db = getFirestore();
  const snap = await db.collection('users')
    .where('role', 'in', ['colaborador', 'gestor_colaborador'])
    .get();
  return snap.docs.map(d => ({ id: d.id, ...d.data() }) as TaskUser);
}

// ── Tarefas ───────────────────────────────────────────────────

export async function getTasksForUser(userId: string): Promise<Task[]> {
  const db = getFirestore();
  const snap = await db.collection('tasks')
    .where('assignTo', '==', userId)
    .where('active', '!=', false)
    .get();
  return snap.docs.map(d => ({ id: d.id, ...d.data() }) as Task);
}

export async function getTodayLogs(userId: string, date: string): Promise<TaskLog[]> {
  const db = getFirestore();
  const snap = await db.collection('logs')
    .where('collabId', '==', userId)
    .where('date', '==', date)
    .get();
  return snap.docs.map(d => ({ id: d.id, ...d.data() }) as TaskLog);
}

// ── Templates / Rotinas ───────────────────────────────────────

export async function getTemplatesByCargo(cargo: string): Promise<Template[]> {
  const db = getFirestore();
  const snap = await db.collection('templates').where('cargo', '==', cargo).get();
  return snap.docs.map(d => ({ id: d.id, ...d.data() }) as Template);
}

export async function getAllTemplates(): Promise<Template[]> {
  const db = getFirestore();
  const snap = await db.collection('templates').get();
  return snap.docs.map(d => ({ id: d.id, ...d.data() }) as Template);
}

export async function getAllRotinas(): Promise<Rotina[]> {
  const db = getFirestore();
  const snap = await db.collection('rotinas').get();
  return snap.docs.map(d => ({ id: d.id, ...d.data() }) as Rotina);
}

// ── Helpers de formatação ─────────────────────────────────────

export function formatTaskList(tasks: Task[], logs: TaskLog[]): string {
  if (tasks.length === 0) return 'Nenhuma tarefa encontrada.';
  const doneIds = new Set(logs.filter(l => l.done).map(l => l.taskId));
  return tasks
    .sort((a, b) => (a.scheduledTime ?? '99:99').localeCompare(b.scheduledTime ?? '99:99'))
    .map(t => {
      const done = doneIds.has(t.id) ? '✅' : '⬜';
      const time = t.scheduledTime ? ` ${t.scheduledTime}` : '';
      const pts = t.points ? ` (${t.points}pts)` : '';
      let days = '';
      if (t.type === 'recorrente_semanal' && t.weekDays?.length) {
        days = ` [${t.weekDays.map(weekdayPt).join(', ')}]`;
      }
      return `${done}${time} ${t.title}${days}${pts}`;
    })
    .join('\n');
}

export function formatTemplateList(templates: Template[]): string {
  if (templates.length === 0) return 'Nenhuma tarefa no template.';
  return templates
    .sort((a, b) => (a.scheduledTime ?? '99:99').localeCompare(b.scheduledTime ?? '99:99'))
    .map(t => {
      const time = t.scheduledTime ? ` ${t.scheduledTime}` : '';
      const pts = t.points ? ` (${t.points}pts)` : '';
      let days = '';
      if (t.type === 'recorrente_semanal' && t.weekDays?.length) {
        days = ` [${t.weekDays.map(weekdayPt).join(', ')}]`;
      }
      const freq = t.type === 'recorrente_diaria' ? '📅 Diária' : '📆 Semanal';
      return `${freq}${time} — ${t.title}${days}${pts}`;
    })
    .join('\n');
}

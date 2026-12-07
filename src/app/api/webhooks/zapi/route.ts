import { logger } from '@/lib/logger';
import { sendText, sendDocument, normalizePhone } from '@/lib/zapi';
import { handleWhatsAppMessage } from '@/server/services/whatsapp-bot';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Webhook Z-API — recebe mensagens do WhatsApp e responde via Nação Tech.
 *
 * Z-API envia um POST para este endpoint a cada mensagem recebida.
 * Payload relevante: { phone, text: { message }, fromMe, type, isGroup }
 *
 * Configure o webhook no painel Z-API:
 *   Instância > Webhooks > "On Message Received" → https://<host>/api/webhooks/zapi
 */
export async function POST(request: Request) {
  let body: Record<string, unknown>;

  try {
    body = await request.json();
  } catch {
    return new Response('Bad Request', { status: 400 });
  }

  // Ignora mensagens enviadas por nós mesmos (Z-API confirma envios com fromMe=true)
  if (body.fromMe === true) {
    return new Response('ok', { status: 200 });
  }

  // Ignora grupos
  if (body.isGroup === true) {
    return new Response('ok', { status: 200 });
  }

  // Só processa mensagens de texto simples
  const msgType = body.type as string | undefined;
  if (msgType !== 'ReceivedCallback') {
    return new Response('ok', { status: 200 });
  }

  const rawPhone = body.phone as string | undefined;
  const textMessage = (body.text as Record<string, unknown> | undefined)?.message as string | undefined;

  if (!rawPhone || !textMessage?.trim()) {
    return new Response('ok', { status: 200 });
  }

  const phone = normalizePhone(rawPhone);

  logger.info('[zapi-webhook] mensagem recebida', { phone, message: textMessage });

  // Responde de forma assíncrona para não dar timeout no Z-API
  void processMessage(phone, textMessage.trim()).catch((err) => {
    logger.error('[zapi-webhook] erro ao processar mensagem', { err, phone });
  });

  return new Response('ok', { status: 200 });
}

async function processMessage(phone: string, message: string) {
  try {
    const result = await handleWhatsAppMessage(phone, message);

    if (result.type === 'text') {
      await sendText(phone, result.text);
    } else {
      // Envia texto + PDF
      await sendText(phone, result.text);
      const base64 = result.pdf.toString('base64');
      await sendDocument(phone, base64, result.pdfName, '📄 Escala gerada pelo Nação Tech');
    }
  } catch (err) {
    logger.error('[zapi-webhook] falha ao enviar resposta', { err, phone });
    // Tenta enviar mensagem de erro amigável
    try {
      await sendText(
        phone,
        '⚠️ Desculpe, tive um problema ao processar sua mensagem. Tente novamente em instantes.',
      );
    } catch {
      // silencia falha dupla
    }
  }
}

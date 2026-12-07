const base = () => {
  const id = process.env.ZAPI_INSTANCE_ID;
  const token = process.env.ZAPI_TOKEN;
  if (!id || !token) throw new Error('ZAPI_INSTANCE_ID e ZAPI_TOKEN são obrigatórios');
  return `https://api.z-api.io/instances/${id}/token/${token}`;
};

const headers = () => ({
  'Content-Type': 'application/json',
  'Client-Token': process.env.ZAPI_CLIENT_TOKEN ?? '',
});

export async function sendText(phone: string, message: string) {
  const res = await fetch(`${base()}/send-text`, {
    method: 'POST',
    headers: headers(),
    body: JSON.stringify({ phone, message }),
  });
  if (!res.ok) throw new Error(`Z-API sendText erro ${res.status}: ${await res.text()}`);
  return res.json();
}

export async function sendDocument(
  phone: string,
  base64: string,
  fileName: string,
  caption?: string,
) {
  const res = await fetch(`${base()}/send-document/pdf`, {
    method: 'POST',
    headers: headers(),
    body: JSON.stringify({ phone, document: base64, fileName, caption: caption ?? '' }),
  });
  if (!res.ok) throw new Error(`Z-API sendDocument erro ${res.status}: ${await res.text()}`);
  return res.json();
}

/** Extrai e normaliza o número de quem enviou (remove @c.us, DDI, etc.) */
export function normalizePhone(raw: string): string {
  return raw.replace(/@.+$/, '').replace(/\D/g, '');
}

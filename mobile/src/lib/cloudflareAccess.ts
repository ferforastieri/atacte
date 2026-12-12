import * as SecureStore from 'expo-secure-store';
import axios, { AxiosResponse } from 'axios';

export const CLOUDFLARE_ACCESS_REJECTED_MESSAGE =
  'O Cloudflare Access recusou o token. Confira o token e a política Service Auth.';

const STORAGE_KEY = 'atacte_cloudflare_access_v1';

export interface CloudflareAccess {
  baseUrl: string;
  token: string;
}

function originOf(url: string): string | null {
  try {
    return new URL(url).origin;
  } catch {
    return null;
  }
}

/** Só envia o token para o servidor ao qual ele foi associado. */
export function sameOrigin(left: string, right: string): boolean {
  const leftOrigin = originOf(left);
  const rightOrigin = originOf(right);
  return Boolean(leftOrigin && rightOrigin && leftOrigin === rightOrigin);
}

/**
 * O Cloudflare Access usa dois valores. O Fernando cola um token único na
 * tela; quando ele vem no formato client-id:client-secret, separamos aqui.
 * O mapeamento de um token opaco em um único header fica pendente de
 * confirmação, por isso este é o único ponto que monta os headers.
 */
export function parseAccessToken(token: string): { clientId: string; clientSecret: string } | null {
  const trimmed = token.trim();
  const separator = trimmed.indexOf(':');
  if (separator <= 0 || separator === trimmed.length - 1) return null;
  const clientId = trimmed.slice(0, separator).trim();
  const clientSecret = trimmed.slice(separator + 1).trim();
  if (!clientId || !clientSecret) return null;
  return { clientId, clientSecret };
}

export function cloudflareAccessHeaders(
  access: Pick<CloudflareAccess, 'token'>,
): Record<string, string> {
  const parsed = parseAccessToken(access.token);
  if (!parsed) return {};
  return {
    'CF-Access-Client-Id': parsed.clientId,
    'CF-Access-Client-Secret': parsed.clientSecret,
  };
}

export async function loadCloudflareAccess(): Promise<CloudflareAccess | null> {
  try {
    const raw = await SecureStore.getItemAsync(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CloudflareAccess>;
    if (
      typeof parsed.baseUrl !== 'string' ||
      typeof parsed.token !== 'string' ||
      !parsed.baseUrl ||
      !parsed.token
    ) {
      return null;
    }
    return { baseUrl: parsed.baseUrl, token: parsed.token };
  } catch {
    return null;
  }
}

export async function saveCloudflareAccess(access: CloudflareAccess): Promise<void> {
  const payload: CloudflareAccess = {
    baseUrl: access.baseUrl.trim().replace(/\/+$/, ''),
    token: access.token.trim(),
  };
  if (!payload.baseUrl || !payload.token) {
    throw new Error('Informe o Token do Cloudflare Access.');
  }
  await SecureStore.setItemAsync(STORAGE_KEY, JSON.stringify(payload));
}

export async function clearCloudflareAccess(): Promise<void> {
  try {
    await SecureStore.deleteItemAsync(STORAGE_KEY);
  } catch {
    // Sem token salvo não há nada para apagar.
  }
}

export function maskAccessToken(token: string): string {
  return token.trim() ? '••••••••' : '';
}

function isAtacteEnvelope(data: unknown): boolean {
  return Boolean(
    data &&
      typeof data === 'object' &&
      'success' in data &&
      typeof (data as { success: unknown }).success === 'boolean',
  );
}

interface AccessBlockInput {
  status?: number;
  location?: string;
  contentType?: string;
  data?: unknown;
}

/**
 * Resposta do Cloudflare Access: redireciona para a tela de login do Access,
 * devolve HTML ou um 401/403 que não é o envelope JSON da API Atacte.
 */
export function isCloudflareAccessBlock(input: AccessBlockInput): boolean {
  if (input.location && /cloudflareaccess\.com/i.test(input.location)) return true;
  if (input.contentType && /text\/html/i.test(input.contentType)) return true;
  if (typeof input.data === 'string' && /<html|cloudflare access/i.test(input.data)) return true;
  return (input.status === 401 || input.status === 403) && !isAtacteEnvelope(input.data);
}

export function isCloudflareAccessBlockResponse(response: AxiosResponse): boolean {
  return isCloudflareAccessBlock({
    status: response.status,
    location: String(response.headers?.location ?? ''),
    contentType: String(response.headers?.['content-type'] ?? ''),
    data: response.data,
  });
}

export function isCloudflareAccessBlockError(error: unknown): boolean {
  return (
    axios.isAxiosError(error) &&
    Boolean(error.response) &&
    isCloudflareAccessBlockResponse(error.response!)
  );
}

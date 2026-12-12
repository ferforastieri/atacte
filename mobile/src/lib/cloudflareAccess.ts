import * as SecureStore from 'expo-secure-store';
import axios, { AxiosResponse } from 'axios';

export const CLOUDFLARE_ACCESS_REJECTED_MESSAGE =
  'O Cloudflare Access recusou o token. Confira o token e a política Service Auth.';

const STORAGE_KEY = 'atacte_cloudflare_access_v1';

export const CLOUDFLARE_ACCESS_INVALID_TOKEN_MESSAGE =
  'Cole as duas linhas do Service Token: CF-Access-Client-Id e CF-Access-Client-Secret.';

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
 * O Cloudflare Access usa dois valores (Client ID e Secret), mas a tela tem
 * um campo único. Aceita o par colado como `client-id:client-secret` ou as
 * duas linhas que o Cloudflare mostra:
 *   CF-Access-Client-Id: ...
 *   CF-Access-Client-Secret: ...
 */
function parseHeaderLines(token: string): { clientId: string; clientSecret: string } | null {
  let clientId = '';
  let clientSecret = '';
  token.split(/\r?\n/).forEach((line) => {
    const trimmed = line.trim();
    const separator = trimmed.indexOf(':');
    if (separator <= 0) return;
    const key = trimmed.slice(0, separator).trim().toLowerCase();
    const value = trimmed.slice(separator + 1).trim();
    if (key === 'cf-access-client-id') clientId = value;
    if (key === 'cf-access-client-secret') clientSecret = value;
  });
  if (!clientId || !clientSecret) return null;
  return { clientId, clientSecret };
}

export function parseAccessToken(token: string): { clientId: string; clientSecret: string } | null {
  const trimmed = token.trim();
  if (!trimmed) return null;

  const headerStyle = /(^|\n)\s*cf-access-client-(id|secret)\s*:/i.test(trimmed);
  if (headerStyle) return parseHeaderLines(trimmed);
  if (trimmed.includes('\n')) return null;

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
  if (!parseAccessToken(payload.token)) {
    throw new Error(CLOUDFLARE_ACCESS_INVALID_TOKEN_MESSAGE);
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

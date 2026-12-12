import axios from 'axios';
import {
  CLOUDFLARE_ACCESS_INVALID_TOKEN_MESSAGE,
  CLOUDFLARE_ACCESS_REJECTED_MESSAGE,
  cloudflareAccessHeaders,
  isCloudflareAccessBlockError,
  isCloudflareAccessBlockResponse,
  parseAccessToken,
} from './cloudflareAccess';

/**
 * Confere se o endereço responde como API Atacte. Com token, os headers do
 * Cloudflare Access entram apenas neste teste.
 */
export async function probeAtacteServer(
  serverUrl: string,
  token?: string,
  timeout = 15000,
): Promise<void> {
  if (token && !parseAccessToken(token)) {
    throw new Error(CLOUDFLARE_ACCESS_INVALID_TOKEN_MESSAGE);
  }
  const headers = token ? cloudflareAccessHeaders({ token }) : undefined;

  let response;
  try {
    response = await axios.get(`${serverUrl.replace(/\/+$/, '')}/auth/me`, {
      timeout,
      validateStatus: (status) => status < 500,
      headers,
    });
  } catch (error) {
    if (headers && isCloudflareAccessBlockError(error)) {
      throw new Error(CLOUDFLARE_ACCESS_REJECTED_MESSAGE);
    }
    throw new Error(
      error instanceof Error && error.message
        ? error.message
        : 'Não foi possível conectar ao servidor',
    );
  }

  if (headers && isCloudflareAccessBlockResponse(response)) {
    throw new Error(CLOUDFLARE_ACCESS_REJECTED_MESSAGE);
  }

  if (
    !response.data ||
    typeof response.data !== 'object' ||
    typeof (response.data as { success?: unknown }).success !== 'boolean'
  ) {
    throw new Error('O endereço informado não aponta para uma API Atacte');
  }
}

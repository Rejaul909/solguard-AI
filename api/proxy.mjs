import { createCoinGeckoProxyWebHandler } from '../server/coingecko-proxy.mjs'

const handler = createCoinGeckoProxyWebHandler()

function methodNotAllowed() {
  return new Response(
    JSON.stringify({
      error: 'METHOD_NOT_ALLOWED',
      message: 'Only GET requests are supported.',
    }),
    {
      headers: {
        'Cache-Control': 'no-store',
        'Content-Type': 'application/json; charset=utf-8',
        'X-Content-Type-Options': 'nosniff',
      },
      status: 405,
    },
  )
}

export async function GET(request) {
  try {
    return await handler(request)
  } catch (error) {
    console.error(
      '[solguard-vercel-proxy] Unhandled request error:',
      error instanceof Error ? error.message : String(error),
    )
    return new Response(
      JSON.stringify({
        error: 'PROXY_INTERNAL_ERROR',
        message: 'Unexpected proxy error occurred.',
      }),
      {
        headers: {
          'Cache-Control': 'no-store',
          'Content-Type': 'application/json; charset=utf-8',
          'X-Content-Type-Options': 'nosniff',
        },
        status: 500,
      },
    )
  }
}

export async function OPTIONS(request) {
  return handler(request)
}

export function POST() {
  return methodNotAllowed()
}

export function PUT() {
  return methodNotAllowed()
}

export function PATCH() {
  return methodNotAllowed()
}

export function DELETE() {
  return methodNotAllowed()
}

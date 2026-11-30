import type { NextRequest } from "next/server";
import { authConfigured, handlers } from "@/lib/auth";

// Sin credenciales de Google configuradas, la ruta no existe (el panel avisa qué falta).
const notConfigured = () => new Response(null, { status: 404 });

export function GET(request: NextRequest) {
  return authConfigured() ? handlers.GET(request) : notConfigured();
}

export function POST(request: NextRequest) {
  return authConfigured() ? handlers.POST(request) : notConfigured();
}

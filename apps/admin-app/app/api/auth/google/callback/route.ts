import { NextResponse, type NextRequest } from 'next/server';
import { AuthError, googleFinish } from '@/server/auth';
import { env } from '@/server/env';

export async function GET(request: NextRequest) {
  const query = request.nextUrl.searchParams;
  let reason = '';
  try {
    await googleFinish(query.get('code'), query.get('state'));
  } catch (error) {
    if (!(error instanceof AuthError)) console.error('[admin] Google sign-in failed:', error);
    reason = error instanceof AuthError && /Too many/.test(error.message) ? '?reason=limited' : '?reason=google';
  }
  return NextResponse.redirect(`${env().origin}/sign-in${reason}`, 303);
}

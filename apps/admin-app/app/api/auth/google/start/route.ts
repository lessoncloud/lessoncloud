import { NextResponse } from 'next/server';
import { AuthError, googleStart } from '@/server/auth';
import { env } from '@/server/env';

export async function GET() {
  try {
    return NextResponse.redirect(await googleStart(), 303);
  } catch (error) {
    if (!(error instanceof AuthError)) throw error;
    return NextResponse.redirect(`${env().origin}/sign-in?reason=google-off`, 303);
  }
}

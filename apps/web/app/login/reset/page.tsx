import { safeNextPath } from '../../../lib/server-session';
import { ResetPasswordForm } from './reset-form';

export const metadata = { title: 'Reset password — LessonCloud' };

export default async function ResetPasswordPage({
  searchParams: pending,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const searchParams = await pending;
  const email = typeof searchParams.email === 'string' ? searchParams.email.slice(0, 254) : '';
  return <ResetPasswordForm next={safeNextPath(searchParams.next)} initialEmail={email} />;
}

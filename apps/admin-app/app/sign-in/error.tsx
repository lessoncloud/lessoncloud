'use client';

export default function SignInError({ error }: { error: Error & { digest?: string } }) {
  return (
    <main className="grid min-h-dvh place-items-center p-4">
      <section role="alert" className="w-full max-w-md space-y-4 rounded-card border border-line bg-surface p-7">
        <p className="font-bold">LessonCloud Admin</p>
        <h1 className="text-xl font-bold">Sign-in is temporarily unavailable</h1>
        <p className="text-sm leading-6">
          We couldn’t load the sign-in page. Try again in a moment. If this continues,
          contact the platform team{error.digest ? ' with the reference below' : ''}.
        </p>
        {error.digest && <p className="font-mono text-xs">Reference {error.digest}</p>}
        <a href="/sign-in" className="btn btn-primary min-h-10 w-full">Try again</a>
      </section>
    </main>
  );
}

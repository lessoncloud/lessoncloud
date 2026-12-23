/** Validate required MSS credentials before the Node server accepts requests. */
export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { mssConfig } = await import('./server/api/lib/mss');
    mssConfig(process.env);
  }
}

/** Only use Google-hosted images for the Google account avatar. */
export function googlePhoto(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 1024) return null;
  try {
    const url = new URL(value);
    if (
      url.protocol !== 'https:' ||
      !url.hostname.endsWith('.googleusercontent.com') ||
      url.username || url.password || url.port
    ) return null;
    return url.href;
  } catch {
    return null;
  }
}

export function profilePhoto(profile: unknown) {
  return googlePhoto((profile as { googlePhoto?: unknown } | null)?.googlePhoto);
}

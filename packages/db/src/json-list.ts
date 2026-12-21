/**
 * MySQL has no array columns, so lists such as `tags` are stored as JSON arrays.
 * Reads come back typed as `JsonValue`; this narrows them to the string list the app expects.
 */
export function stringList(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string')
    : [];
}

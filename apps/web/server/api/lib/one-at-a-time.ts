/**
 * Lets heavy work through one piece at a time, in the order it arrived. A large 3D model takes
 * hundreds of MB while it is converted, and several at once can use up the server's memory, which
 * stops LessonCloud for everyone.
 */
export function oneAtATime() {
  let last: Promise<unknown> = Promise.resolve();
  /** Resolves when it is this caller's turn, with the function that ends the turn. */
  return async function turn(): Promise<() => void> {
    const before = last;
    let done!: () => void;
    last = new Promise<void>((resolve) => (done = resolve));
    await before;
    return done;
  };
}

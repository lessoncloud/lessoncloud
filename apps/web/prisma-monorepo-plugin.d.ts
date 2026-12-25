// The package ships no types; it exports one webpack plugin.
declare module '@prisma/nextjs-monorepo-workaround-plugin' {
  export class PrismaPlugin {
    apply(compiler: unknown): void;
  }
}

import { LoadingState } from "@/components/orbit-loader";

const HINTS = [
  "Gathering your lessons and models.",
  "Tip: every 3D model can be annotated before you teach with it.",
  "Lessons you build are saved to Teaching materials.",
] as const;

export default function ConsoleLoading() {
  return (
    <LoadingState
      variant="page"
      label="Getting your workspace ready…"
      hints={HINTS}
    />
  );
}

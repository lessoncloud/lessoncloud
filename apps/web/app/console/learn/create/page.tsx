import dynamic from "next/dynamic";
import { LessonWizard } from "../../../../components/lesson-wizard";
import { PersonalLearningAgent } from "../../../../components/personal-learning-agent";
import { LoadingState } from "@/components/orbit-loader";

const LessonEditor = dynamic(
  () =>
    import("../../../../components/lesson-editor").then(
      (module) => module.LessonEditor,
    ),
  {
    loading: () => (
      <LoadingState variant="block" label="Opening lesson editor…" />
    ),
  },
);

/**
 * Creating a lesson starts with the guided wizard (prompt → format → audience → 3D models → timed
 * outline → lesson). The lesson agent chat stays one tap away at `?chat=1`, and opening a
 * conversation (`?thread=`) or a draft (`?plan=`) goes straight to it. `?manual=1` is the recovery
 * path offered when the AI service fails.
 */
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = await searchParams;
  if (query.manual === "1") return <LessonEditor />;
  const chat = [
    "chat",
    "thread",
    "plan",
    "task",
    "attach",
    "sources",
    "asset",
    "model",
    "visualPreference",
  ];
  if (chat.some((key) => query[key])) return <PersonalLearningAgent />;
  return <LessonWizard />;
}

export const metadata = { title: "Create lesson — LessonCloud" };

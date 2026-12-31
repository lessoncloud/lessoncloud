/** An institution's confirmation when it invites a student. `required` holds the form until it is ticked. */
export function StudentConsent() {
  return (
    <label className="flex items-start gap-3 text-sm leading-relaxed">
      <input type="checkbox" required className="mt-1 size-4 shrink-0 accent-brand" />
      <span>
        This student is 18 or older, or we have the consent of their parent or guardian for them to use LessonCloud.
      </span>
    </label>
  );
}

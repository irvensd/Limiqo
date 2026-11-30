import CommandPage from "@/components/CommandPage";
import WeeklyReview from "@/components/WeeklyReview";

export default function ReviewScreen() {
  return (
    <CommandPage title="Review" subtitle="See what moved this week and make room for what’s next.">
      <WeeklyReview />
    </CommandPage>
  );
}

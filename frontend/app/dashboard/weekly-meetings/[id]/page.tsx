import { redirect } from "next/navigation";

export default async function WeeklyMeetingDetailRedirectPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  redirect(`/dashboard/whats-up-madani/${id}`);
}

import { AnalyticsDashboard } from "@/components/analytics-dashboard";

export const metadata = {
  title: "Analytics | Alumnx AI Labs Assistant",
  description:
    "Monitor question categories, Human Provided vs AI Evaluated sentiment, token usage, and estimated costs.",
};

export default function DashboardPage() {
  return <AnalyticsDashboard />;
}

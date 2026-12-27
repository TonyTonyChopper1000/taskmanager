import { HomeScreen } from "@/components/home/home-screen";
import { SetupNotice } from "@/components/setup-notice";
import { isConfigured } from "@/lib/server/db";
import { getHome } from "@/lib/server/queries";

export const dynamic = "force-dynamic";

/** `/` and `/konu` share this screen, so expanding KONU never reloads the page. */
export default async function HomeLayout({ children }: { children: React.ReactNode }) {
  if (!isConfigured()) return <SetupNotice />;
  return (
    <>
      <HomeScreen initial={await getHome()} />
      {children}
    </>
  );
}

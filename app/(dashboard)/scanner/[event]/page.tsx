import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getCurrentUser } from "@/auth";

import { EVENTS, type Event } from "@/config/qr-code";
import { isVolunteer } from "@/lib/utils";
import { BeaverPage } from "@/components/beaver/BeaverPage";
import { btn } from "@/components/beaver/styles";
import { Scanner } from "@/components/scanner/Scanner";

const ledes: Partial<Record<Event, string>> = {
  challenge: "Scan the code on a hacker's challenge page to give them the points.",
  "shop-redeem": "Scan the pickup code from a hacker's checkout page.",
};

const formatEventName = (event: string) => {
  const text = event.replace("hackathon-check-in", "hackathon-check--in")
    .replace("shop-redeem", "store-pickups").split("-").join(" ").replace("  ", "-");
  return text.charAt(0).toUpperCase() + text.slice(1);
};

export default async function ScannerEventPage(props: {
  params: Promise<{ event: string }>;
}) {
  const params = await props.params;
  const currentUser = await getCurrentUser();

  if (!currentUser?.id) {
    redirect("/sign-in");
  }

  if (!isVolunteer(currentUser.role)) {
    redirect("/qr-code");
  }

  // Validate event parameter
  const eventParam = params.event;
  if (!EVENTS.includes(eventParam as Event)) {
    notFound();
  }

  const selectedEvent = eventParam as Event;

  return (
    <BeaverPage
      crumb="CREW / SCANNER"
      title={formatEventName(selectedEvent)}
      lede={ledes[selectedEvent] ?? "Point the camera at a hacker's pass."}
      actions={
        <Link href="/scanner" className={btn("soft", "sm")}>
          All scanners
        </Link>
      }
    >
      <Scanner selectedEvent={selectedEvent} />
    </BeaverPage>
  );
}

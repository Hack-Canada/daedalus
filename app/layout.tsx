import { ThemeProvider } from "next-themes";
import type { Metadata } from "next";

import "./globals.css";

import { headers } from "next/headers";
import Script from "next/script";
import { auth } from "@/auth";
import { SessionProvider } from "next-auth/react";

import { ogImagePath, phaseShareCopy } from "@/config/phase-copy";
import { eventVenue, hackathonYear, siteConfig } from "@/config/site";
import { getActiveBanners } from "@/lib/db/queries/banner";
import { isJudgingPath } from "@/lib/clarity";
import { azeret, fredoka, londrina, radioCanada, rubik } from "@/lib/fonts";
import { getPhaseState } from "@/lib/phase";
import { cn } from "@/lib/utils";
import { Toaster } from "@/components/ui/sonner";
import { ClarityTracker } from "@/components/ClarityTracker";
import { PhaseProvider } from "@/components/phase/PhaseProvider";
import { PhaseSwitcher } from "@/components/phase/PhaseSwitcher";
import { SiteBanner } from "@/components/SiteBanner";

export async function generateMetadata(): Promise<Metadata> {
  const path = (await headers()).get("x-pathname") ?? "";
  if (path === "/operations" || path.startsWith("/operations/"))
    return { title: "Operations | Hack Canada", robots: { index: false, follow: false } };
  const { phase } = await getPhaseState();
  const copy = phaseShareCopy[phase];
  const image = {
    url: ogImagePath(phase),
    width: 1200,
    height: 630,
    alt: copy.ogAlt,
  };

  return {
    title: {
      template: `%s | ${siteConfig.title}`,
      default: copy.title,
    },
    description: copy.description,
    metadataBase: siteConfig.metadataBase,
    openGraph: {
      ...siteConfig.openGraph,
      title: copy.ogTitle,
      description: copy.description,
      images: [image],
    },
    twitter: {
      ...siteConfig.twitter,
      title: copy.ogTitle,
      description: copy.description,
      images: [image.url],
    },
    keywords: siteConfig.keywords,
    robots: siteConfig.robots,
    alternates: {
      canonical: "./",
    },
  };
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const path = (await headers()).get("x-pathname") ?? "";
  if (path === "/operations" || path.startsWith("/operations/")) {
    // Independent shell: no primary DB, session refresh, analytics or public metadata.
    return (
      <html lang="en" suppressHydrationWarning>
        <body className={cn(rubik.variable, londrina.variable)}>
          <ThemeProvider attribute="class" defaultTheme="dark" enableSystem={false} disableTransitionOnChange>
            {children}
          </ThemeProvider>
        </body>
      </html>
    );
  }
  const session = await auth();
  // Scores and private notes must never reach session replay.
  const judging = isJudgingPath((await headers()).get("x-pathname") ?? "");
  // Nothing leaves this machine in a rehearsal, analytics included.
  const analytics = !judging && process.env.JUDGING_REHEARSAL !== "1";
  const banners = judging ? [] : await getActiveBanners(session?.user?.id);
  const phase = await getPhaseState();
  const copy = phaseShareCopy[phase.phase];
  const site = siteConfig.metadataBase.origin;
  const socials = [
    "https://hackcanada.org",
    "https://www.linkedin.com/company/hack-canada/",
    "https://www.instagram.com/hackcanada/",
    "https://x.com/hack_canada_",
  ];
  const organization = {
    "@type": "Organization",
    name: "Hack Canada",
    url: "https://hackcanada.org",
    logo: `${site}/hack-canada-logo.png`,
    sameAs: socials,
  };

  // Structured data for SEO
  const structuredData = {
    "@context": "https://schema.org",
    "@type": "Event",
    name: `Hack Canada ${hackathonYear}`,
    description: copy.description,
    startDate: phase.dates.eventStart,
    endDate: phase.dates.eventEnd,
    eventStatus: "https://schema.org/EventScheduled",
    eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode",
    location: {
      "@type": "Place",
      name: eventVenue,
      address: {
        "@type": "PostalAddress",
        addressLocality: "Toronto",
        addressRegion: "ON",
        addressCountry: "CA",
      },
    },
    organizer: organization,
    offers: {
      "@type": "Offer",
      price: "0",
      priceCurrency: "CAD",
      availability:
        phase.phase === "registration-open"
          ? "https://schema.org/InStock"
          : "https://schema.org/SoldOut",
      url: `${site}/apply`,
    },
    image: `${site}${ogImagePath(phase.phase)}`,
    url: site,
  };

  const websiteStructuredData = {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: "Hack Canada Hacker Portal",
    alternateName: ["HC Hacker Portal", "Hack Canada Portal", "HC Portal"],
    url: site,
    description: copy.description,
  };

  const organizationStructuredData = {
    "@context": "https://schema.org",
    ...organization,
    alternateName: "HC",
    foundingDate: "2024",
    contactPoint: {
      "@type": "ContactPoint",
      email: "hi@hackcanada.org",
      contactType: "Customer Service",
      areaServed: "CA",
      availableLanguage: ["English", "French"],
    },
  };

  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData) }}
        />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify(websiteStructuredData),
          }}
        />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify(organizationStructuredData),
          }}
        />
      </head>
      <body className={cn(
          rubik.variable,
          londrina.variable,
          fredoka.variable,
          azeret.variable,
          radioCanada.variable,
        )}>
        <ThemeProvider attribute="class" defaultTheme="dark" enableSystem={false} disableTransitionOnChange>
        <PhaseProvider value={phase}>
          <SiteBanner banners={banners} />
          {/* Judging screens keep their main button at the bottom. */}
          <Toaster richColors position={judging ? "top-center" : "bottom-center"} />
          <SessionProvider session={session}>
            <ClarityTracker />
            <div className="flex h-full min-h-svh flex-col">{children}</div>
          </SessionProvider>
          {process.env.NODE_ENV === "development" ? <PhaseSwitcher /> : null}
        </PhaseProvider>
        </ThemeProvider>
      </body>
      {analytics ? (
        <Script id="clarity-script" strategy="afterInteractive">
          {`
    (function(c,l,a,r,i,t,y){
        c[a]=c[a]||function(){(c[a].q=c[a].q||[]).push(arguments)};
        t=l.createElement(r);t.async=1;t.src="https://www.clarity.ms/tag/"+i;
        y=l.getElementsByTagName(r)[0];y.parentNode.insertBefore(t,y);
    })(window, document, "clarity", "script", "vcg0101ac4");`}
        </Script>
      ) : null}
    </html>
  );
}

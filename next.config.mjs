/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // The dev badge sits right on top of the judging buttons.
  ...(process.env.JUDGING_REHEARSAL === "1" ? { devIndicators: false } : {}),
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "lh3.googleusercontent.com" },
      { protocol: "https", hostname: "avatars.githubusercontent.com" },
    ],
  },
  // Old links. Wallet passes already on phones still point at /points-history.
  async redirects() {
    return [
      { source: "/points-history", destination: "/shops", permanent: false },
      {
        source: "/bets/:old(cups|games|timber|leaderboard)",
        destination: "/bets",
        permanent: false,
      },
    ];
  },
};

export default nextConfig;

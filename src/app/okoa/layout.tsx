import type { Metadata, Viewport } from "next";

export const viewport: Viewport = {
  themeColor: "#6366f1",
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
};

export const metadata: Metadata = {
  metadataBase: new URL("https://growpesa.co.ke"),
  title: "Buy Me Soda 🥤",
  description: "Buy me a soda via M-Pesa. 100% goes directly to the creator.",
  manifest: "/okoa-manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "Buy Me Soda",
  },
  icons: {
    icon: [
      { url: "/okoa-icon-192-v2.png", sizes: "192x192", type: "image/png" },
      { url: "/okoa-icon-512-v2.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [
      { url: "/okoa-icon-192-v2.png", sizes: "192x192", type: "image/png" },
    ],
  },
  openGraph: {
    title: "Buy Me Soda 🥤",
    description: "Buy me a soda via M-Pesa. 100% goes directly to the creator.",
    url: "https://growpesa.co.ke/okoa",
    siteName: "Buy Me Soda",
    images: [
      {
        url: "https://growpesa.co.ke/og-image.png",
        width: 1200,
        height: 630,
        alt: "Buy Me Soda 🥤",
      },
    ],
    locale: "en_KE",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "Buy Me Soda 🥤",
    description: "Buy me a soda via M-Pesa. 100% goes directly to the creator.",
    images: ["https://growpesa.co.ke/og-image.png"],
  },
};

export default function OkoaLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-screen bg-slate-950 text-white font-sans">
      {children}
    </div>
  );
}
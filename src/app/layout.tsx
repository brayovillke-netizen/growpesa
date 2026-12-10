import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import "./globals.css";

const inter = Inter({ subsets: ["latin"] });

export const viewport: Viewport = {
  themeColor: "#10b981",
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
};

export const metadata: Metadata = {
  title: "GrowPesa Vault",
  description: "Modern savings and micro-loan vault",
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "GrowPesa",
  },
  // 🔥 ADDED: Open Graph for WhatsApp/Twitter Previews
  openGraph: {
    title: "GrowPesa Vault",
    description: "Modern savings and micro-loan vault. Grow your wealth effortlessly.",
    url: "https://growpesa.co.ke",
    siteName: "GrowPesa",
    images: [
      {
        url: "https://growpesa.co.ke/og-image.png", // Make sure this file is in your public folder
        width: 1200,
        height: 630,
        alt: "GrowPesa Vault",
      },
    ],
    locale: "en_KE",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "GrowPesa Vault",
    description: "Modern savings and micro-loan vault. Grow your wealth effortlessly.",
    images: ["https://growpesa.co.ke/og-image.png"],
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className={inter.className}>
        {children}
        
        {/* Register Service Worker */}
        <script
          dangerouslySetInnerHTML={{
            __html: `
              if ('serviceWorker' in navigator) {
                window.addEventListener('load', function() {
                  navigator.serviceWorker.register('/sw.js').then(
                    function(registration) {
                      console.log('SW registered');
                    },
                    function(err) {
                      console.log('SW registration failed: ', err);
                    }
                  );
                });
              }
            `,
          }}
        />
      </body>
    </html>
  );
}
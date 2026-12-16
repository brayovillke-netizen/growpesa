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
  interactiveWidget: "resizes-content",
};

export const metadata: Metadata = {
  metadataBase: new URL("https://growpesa.co.ke"),
  title: "GrowPesa Vault",
  description: "Modern savings and micro-loan vault",
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "GrowPesa",
  },
  icons: {
    icon: [
      { url: "/icon-192x192-v2.png", sizes: "192x192", type: "image/png" },
      { url: "/icon-512x512-v2.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [
      { url: "/icon-192x192-v2.png", sizes: "192x192", type: "image/png" },
    ],
  },
  openGraph: {
    title: "GrowPesa Vault",
    description: "Modern savings and micro-loan vault. Grow your wealth effortlessly.",
    url: "https://growpesa.co.ke",
    siteName: "GrowPesa",
    images: [
      {
        url: "https://growpesa.co.ke/og-image.png",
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
    <html lang="en" className="dark" suppressHydrationWarning>
      <body className={inter.className}>
        <script
          dangerouslySetInnerHTML={{
            __html: `
              try {
                const theme = localStorage.getItem('growpesa_theme');
                if (theme === 'light') {
                  document.documentElement.classList.remove('dark');
                } else {
                  document.documentElement.classList.add('dark');
                }
              } catch (e) {}
            `,
          }}
        />
        {children}
        <script
          dangerouslySetInnerHTML={{
            __html: `
              if ('serviceWorker' in navigator) {
                window.addEventListener('load', function() {
                  navigator.serviceWorker.register('/sw.js').then(
                    function(registration) { console.log('SW registered'); },
                    function(err) { console.log('SW registration failed: ', err); }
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
import type { Metadata, Viewport } from "next";
import { JetBrains_Mono } from "next/font/google";

import { I18nProvider } from "@/components/i18n-provider";
import { ThemeProvider } from "@/components/theme-provider";
import { Toaster } from "@/components/ui/sonner";

import "./globals.css";

const jetbrains = JetBrains_Mono({
  variable: "--font-jetbrains",
  subsets: ["latin", "cyrillic"],
});

export const metadata: Metadata = {
  title: "Cursor",
  description: "Local chat and terminal on your phone",
  applicationName: "Cursor",
  appleWebApp: {
    capable: true,
    title: "Cursor",
    statusBarStyle: "black-translucent",
  },
  icons: {
    icon: [{ url: "/cursor-icon-192.png", sizes: "192x192", type: "image/png" }],
    apple: [{ url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#171717",
  viewportFit: "cover",
  interactiveWidget: "resizes-content",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="uk"
      className={`${jetbrains.variable} dark h-full antialiased`}
      suppressHydrationWarning
    >
      <body className="fixed inset-0 overflow-hidden bg-background font-sans text-foreground">
        <ThemeProvider>
          <I18nProvider>
            {children}
            <Toaster />
          </I18nProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}

import { Analytics } from "@vercel/analytics/next";
import type { Metadata } from "next";
import { Doto, Host_Grotesk } from "next/font/google";
import Nav from "./components/Nav";
import { site } from "./lib/content";
import "./globals.css";

const host = Host_Grotesk({ subsets: ["latin"], variable: "--font-host" });
const doto = Doto({ subsets: ["latin"], weight: "900", variable: "--font-doto", preload: false });

export const metadata: Metadata = {
  metadataBase: new URL("https://www.eshu.earth"),
  title: site.title,
  description: site.description,
  openGraph: { type: "website", siteName: "Eshu Belgotra" },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className={`${host.variable} ${doto.variable} dark`} suppressHydrationWarning>
      <head>
        {/* Apply theme before first paint to avoid a flash. Defaults to dark. */}
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var t=localStorage.getItem('theme');if(t==='light'){document.documentElement.classList.remove('dark')}else{document.documentElement.classList.add('dark');if(!t){localStorage.setItem('theme','dark')}}}catch(e){document.documentElement.classList.add('dark')}})();`,
          }}
        />
      </head>
      <body className="font-sans">
        <Nav />
        {children}
        <Analytics />
      </body>
    </html>
  );
}
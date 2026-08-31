import { Archivo } from "next/font/google";

const chrome = Archivo({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  display: "block",
  variable: "--font-chrome-loaded",
});

/** Sign-in lives in its own route group so it is not wrapped by the app shell. */
export default function AuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div
      className={`dark grid min-h-svh place-items-center bg-background ${chrome.className}`}
    >
      {children}
    </div>
  );
}

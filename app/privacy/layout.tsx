import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Privacy at Cinq jours",
  description:
    "What Cinq jours keeps in your browser, what leaves your device, and what it never does with your data.",
};

export default function PrivacyLayout({ children }: { children: React.ReactNode }) {
  return children;
}

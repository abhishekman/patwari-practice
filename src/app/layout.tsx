import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "Patwari Practice Set",
    template: "%s · Patwari Practice Set",
  },
  description:
    "Bilingual (Hindi–English) HP Patwari exam practice with authentic previous-year questions and full 120-question mock tests.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full">
      <body className="flex min-h-full flex-col">{children}</body>
    </html>
  );
}

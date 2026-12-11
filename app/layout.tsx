import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "CloudWave Music — tu música, a tu manera",
  description: "Tu biblioteca musical personal para escuchar y organizar.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="es">
      <body>{children}</body>
    </html>
  );
}

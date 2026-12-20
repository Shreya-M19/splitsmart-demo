import './globals.css';

export const metadata = {
  title: 'contri_TTMM — Live Group Contri & Settlement Engine',
  description: 'Natural-language group expense splitting and minimum-transfer settlements.',
};

export const viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}

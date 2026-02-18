export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <div className="p-3 md:p-6 bg-bg min-h-screen">{children}</div>;
}

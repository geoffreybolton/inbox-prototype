import "./globals.css";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth/authOptions";
import ClientProvider from "@/components/ClientProvider";

export default async function RootLayout({
    children,
}: {
    children: React.ReactNode;
}) {
    // Fetch the session on the server
    const session = await getServerSession(authOptions);

    return (
        <html lang="en">
        <body>
        {/* Pass the session to the Client Component */}
        <ClientProvider session={session}>{children}</ClientProvider>
        </body>
        </html>
    );
}

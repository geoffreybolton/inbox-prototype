"use client";
import { ApolloProvider } from "@apollo/client";
import { SessionProvider } from "next-auth/react";
import SessionRefresher from "./SessionRefresher";
import { client } from "@/lib/apolloClient";

export default function ClientProvider({
    children,
    session,
}: {
    children: React.ReactNode;
    session: any;
}) {
    return (
        <ApolloProvider client={client}>
            <SessionProvider session={session}>
                <SessionRefresher interval={45 * 60 * 1000} />
                {children}
            </SessionProvider>
        </ApolloProvider>
    );
}

"use client";
import { useEffect } from "react";
import { getSession } from "next-auth/react";
import { ApolloClient, gql, useApolloClient } from "@apollo/client";
import { extendSession } from "@/lib/extendSession";

async function findUnexpiredSessionTokenByEmail(
    apolloClient: ApolloClient<any>,
    email: string
): Promise<string | null> {
    const nowISO = new Date().toISOString();
    const GET_SESSIONS_BY_EMAIL = gql`
      query GetSessionsByEmail($email: String!) {
        queryUser(filter: { email: { eq: $email } }) {
          sessions(order: { desc: expires }, first: 1) {
            id
            sessionToken
            expires
          }
        }
      }
    `;

    try {
        const { data } = await apolloClient.query<{
            queryUser: Array<{
                sessions: Array<{
                    id: string;
                    sessionToken: string;
                    expires: string;
                }>;
            }>;
        }>({
            query: GET_SESSIONS_BY_EMAIL,
            variables: { email },
            fetchPolicy: "network-only",
        });

        const userData = data.queryUser?.[0];
        if (!userData || !userData.sessions?.length) {
            console.warn("No sessions found for user email:", email);
            return null;
        }

        const newestSession = userData.sessions[0];
        if (newestSession.expires <= nowISO) {
            console.warn("Session is expired for user:", email);
            return null;
        }
        return newestSession.sessionToken;
    } catch (err) {
        console.error("Error fetching sessions by email:", err);
        return null;
    }
}

/**
 * Polls NextAuth's getSession() at a given interval (in ms)
 * This triggers token refresh logic if it's about to expire
 */
export default function SessionRefresher({
    interval = 45 * 60 * 1000, // 45 minutes by default
}: {
    interval?: number;
}) {
    const apolloClient = useApolloClient();

    useEffect(() => {
        const handle = setInterval(() => {
            getSession()
                .then((session) => {
                    if (!session?.user?.email || !session.user?.id) {
                        return;
                    }

                    findUnexpiredSessionTokenByEmail(apolloClient, session.user.email)
                        .then((maybeToken) => {
                            if (maybeToken) {
                                extendSession(maybeToken, session.user!.id).catch((err) => {
                                    console.error("Failed to extend session:", err);
                                });
                            }
                        })
                        .catch((err) => {
                            console.error("Failed to find unexpired session token:", err);
                        });
                })
                .catch((err) => {
                    console.error("Failed to get session:", err);
                });
        }, interval);

        return () => clearInterval(handle);
    }, [interval, apolloClient]);

    return null;
}

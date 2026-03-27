import { NextResponse } from "next/server";
import { GraphQLClient } from "graphql-request";
import jwt from "jsonwebtoken";

const client = new GraphQLClient(process.env.DGRAPH_GRAPHQL_ENDPOINT!, {
    headers: {
        "Content-Type": "application/json",
        "Dg-Auth": process.env.DGRAPH_GRAPHQL_KEY!,
        "X-Hubspark-Auth": process.env.SECRET!,
    },
});

export async function POST(request: Request) {
    try {
        const { sessionToken, userId } = await request.json();

        if (!sessionToken || !userId) {
            return NextResponse.json(
                { error: "Missing sessionToken or userId in request body" },
                { status: 400 }
            );
        }

        let oldPayload;
        try {
            oldPayload = jwt.verify(sessionToken, process.env.SECRET!, {
                algorithms: ["HS256"],
            });
        } catch (err) {
            console.error("Failed to verify old token:", err);
            return NextResponse.json(
                { error: "Invalid or expired old token" },
                { status: 401 }
            );
        }

        const { exp, iat, ...rest } = oldPayload as jwt.JwtPayload;

        if (rest.userId && rest.userId !== userId) {
            console.warn("Token userId does not match the request userId!");
            return NextResponse.json({ error: "Mismatched userId" }, { status: 403 });
        }

        const newExp = Math.floor(Date.now() / 1000) + 60 * 60; // 1 hour from now
        const newPayload = {
            ...rest,
            iat: Math.floor(Date.now() / 1000),
            exp: newExp,
        };

        const newJWT = jwt.sign(newPayload, process.env.SECRET!, {
            algorithm: "HS256",
        });

        const newExpiresISO = new Date(Date.now() + 60 * 60 * 1000).toISOString();
        const updateMutation = `
          mutation UpdateSessionExpiration(
            $oldToken: String!
            $newToken: String!
            $expires: DateTime!
          ) {
            updateSession(
              input: {
                filter: { sessionToken: { eq: $oldToken } }
                set: {
                  sessionToken: $newToken
                  expires: $expires
                }
              }
            ) {
              session {
                id
                sessionToken
                expires
              }
            }
          }
        `;
        const updateVariables = {
            oldToken: sessionToken,
            newToken: newJWT,
            expires: newExpiresISO,
        };
        await client.request(updateMutation, updateVariables);

        return NextResponse.json({ message: "Session extended successfully" });
    } catch (error) {
        console.error("Error extending session:", error);
        return NextResponse.json({ error: String(error) }, { status: 500 });
    }
}

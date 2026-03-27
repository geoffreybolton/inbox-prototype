import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth/authOptions";

export async function GET(req: NextRequest) {
    const session = await getServerSession(authOptions);
    if (session?.provider !== "facebook_business") return;

    if (!session?.accessToken) {
        return NextResponse.json(
            { error: "No Facebook user token in session" },
            { status: 401 }
        );
    }

    const index = Number(req.nextUrl.searchParams.get("index") ?? 0);

    try {
        const resp = await fetch(
            `https://graph.facebook.com/v18.0/me/accounts?access_token=${session.accessToken}`
        );
        const data = await resp.json();

        if (!resp.ok) {
            return NextResponse.json({ error: data }, { status: 502 });
        }

        const page = data.data?.[index];
        if (!page) {
            return NextResponse.json(
                { error: "User manages no pages (or index out of range)" },
                { status: 404 }
            );
        }

        return NextResponse.json({
            pageToken: page.access_token,
            pageId: page.id,
            pageName: page.name,
        });
    } catch (err) {
        return NextResponse.json({ error: String(err) }, { status: 500 });
    }
}

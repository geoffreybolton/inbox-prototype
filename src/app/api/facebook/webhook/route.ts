import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";

const APP_SECRET = process.env.FACEBOOK_APP_SECRET!;
const VERIFY_TOKEN = process.env.FACEBOOK_VERIFY_TOKEN!;
const DGRAPH_URL = process.env.DGRAPH_GRAPHQL_ENDPOINT!;
const DG_AUTH_KEY = process.env.DGRAPH_GRAPHQL_KEY!;
const DG_SECRET = process.env.SECRET!;

export async function GET(req: NextRequest) {
    const { searchParams } = new URL(req.url);
    if (
        searchParams.get("hub.mode") === "subscribe" &&
        searchParams.get("hub.verify_token") === VERIFY_TOKEN
    ) {
        return new NextResponse(searchParams.get("hub.challenge")!, { status: 200 });
    }
    return new NextResponse("Forbidden", { status: 403 });
}

export async function POST(req: NextRequest) {
    const raw = await req.arrayBuffer();
    const sig = req.headers.get("x-hub-signature-256") ?? "";
    if (!verifySig(Buffer.from(raw), sig, APP_SECRET)) {
        return new NextResponse("Bad signature", { status: 403 });
    }

    const body = JSON.parse(Buffer.from(raw).toString());

    try {
        for (const entry of body.entry ?? []) {
            const facebookPageId = entry.id;
            for (const ev of entry.messaging ?? []) {
                if (!ev.message || ev.message.is_echo) continue;
                await persistInbound(ev, facebookPageId);
            }
        }
        return new NextResponse("OK", { status: 200 });
    } catch (err) {
        console.error("FB webhook error", err);
        return new NextResponse("Server error", { status: 500 });
    }
}

function verifySig(buf: Buffer, sigHeader: string, secret: string) {
    const expect = `sha256=${crypto.createHmac("sha256", secret).update(buf).digest("hex")}`;
    return crypto.timingSafeEqual(Buffer.from(expect), Buffer.from(sigHeader));
}

async function persistInbound(ev: any, facebookPageId: string) {
    const convKey = `${facebookPageId}-${ev.sender.id}`;

    const q = `
      mutation UpsertInbound(
        $mid: String!
        $cKey: String!
        $text: String!
        $ts: DateTime!
        $page: String!
      ) @upsert {
        query {
          dup as dupMsg(func: eq(FacebookMessage.requestId, $mid))
          conv as c(func: eq(Conversation.id, $sender))
        }
        mutation @if(eq(len(dup),0)) {
          set {
            uid(conv) <dgraph.type> "Conversation" .
            uid(conv) <Conversation.id> $cKey .
            uid(conv) <Conversation.facebookPageId> $page .
            uid(conv) <Conversation.type> "direct" .
            uid(conv) <Conversation.startedAt> $ts .
            uid(conv) <Conversation.lastUpdated> $ts .

            _:msg <dgraph.type> "FacebookMessage" .
            _:msg <FacebookMessage.requestId> $mid .
            _:msg <FacebookMessage.fbMessageId> $mid .
            _:msg <FacebookMessage.content> $text .
            _:msg <FacebookMessage.status> "received" .
            _:msg <FacebookMessage.direction> "inbound" .
            _:msg <FacebookMessage.timestamp> $ts .
            uid(conv) <Conversation.facebookMessages> _:msg .
          }
        }
      }`;

    const vars = {
        mid: ev.message.mid,
        cKey: convKey,
        page: facebookPageId,
        text: ev.message.text ?? "",
        ts: new Date(ev.timestamp).toISOString(),
    };

    const r = await fetch(DGRAPH_URL, {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            "Dg-Auth": DG_AUTH_KEY,
            "X-Hubspark-Auth": DG_SECRET,
        },
        body: JSON.stringify({ query: q, variables: vars }),
    });
    const j = await r.json();
    if (j.errors) throw new Error(JSON.stringify(j.errors));
}

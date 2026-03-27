import { NextRequest, NextResponse } from "next/server";
import { google } from "googleapis";
import { randomBytes } from "crypto";

const PARTNER_ID = process.env.GOOGLE_PARTNER_ID!;
const DG_URL = process.env.DGRAPH_GRAPHQL_ENDPOINT!;
const DG_KEY = process.env.DGRAPH_GRAPHQL_KEY!;
const DG_SECRET = process.env.SECRET!;
const WEBHOOK_URL = process.env.GOOGLE_BM_WEBHOOK_URL!;

async function storeSecret(agentId: string, brandId: string, secret: string, customerUserId?: string) {
    await fetch(DG_URL, {
        method : "POST",
        headers: {
            "Content-Type": "application/json",
            "Dg-Auth": DG_KEY,
            "X-Hubspark-Auth": DG_SECRET,
        },
        body: JSON.stringify({
            query: `
              mutation ($a: String!, $b: String!, $s: String!, $u: String) {
                addBMWebhookSecret(input:[{
                  agentId: $a, brandId: $b, webhookSecret: $s, customerUserId: $u
                }]) { bmWebhookSecret { id } }
              }`,
            variables: { a: agentId, b: brandId, s: secret, u: customerUserId ?? null },
        }),
    });
}

export async function POST(req: NextRequest) {
    try {
        const { brandName, agentDisplayName, customerUserId } = await req.json();
        if (!brandName || !agentDisplayName)
            return NextResponse.json({ error: "Missing params" }, { status: 400 });

        const auth = new google.auth.GoogleAuth({
            scopes: ["https://www.googleapis.com/auth/businesscommunications"],
        });
        const bc = google.businesscommunications({
            version: "v1",
            auth,
        });

        const [brand] = await bc.partners.brands.create({
            parent: `partners/${PARTNER_ID}`,
            requestBody: { displayName: brandName },
        });

        const brandId = brand.data.name!; // e.g. partners/123/brands/456

        const [agent] = await bc.brands.agents.create({
            parent: brandId,
            requestBody: { displayName: agentDisplayName },
        });
        const agentIdFull = agent.data.name!;
        const agentId = agentIdFull.split("/").pop();

        const secret = randomBytes(32).toString("hex");
        const webhookUrl = `${WEBHOOK_URL}?agentId=${agentId}`;

        await bc.brands.agents.updateWebhook({
            name: agentIdFull,
            updateMask: "webhook",
            requestBody: {
                webhook: {
                    uri: webhookUrl,
                    secret,
                },
            },
        });

        await storeSecret(agentId, brandId, secret, customerUserId);

        return NextResponse.json({
            ok: true,
            brandId,
            agentId,
            webhook: webhookUrl,
        });
    } catch (e: any) {
        console.error(e);
        return NextResponse.json({ error: e.message }, { status: 500 });
    }
}

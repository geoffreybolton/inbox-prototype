import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';

const GRAPHQL_ENDPOINT = process.env.DGRAPH_GRAPHQL_ENDPOINT!;
const DGRAPH_KEY = process.env.DGRAPH_GRAPHQL_KEY!;
const DG_SECRET = process.env.SECRET!;
const WEBHOOK_SECRET = process.env.GOOGLE_BM_WEBHOOK_SECRET!;

function validSignature(req: NextRequest, raw: Buffer) {
    const sigHeader = req.headers.get('X-Goog-Signature');
    if (!sigHeader || !WEBHOOK_SECRET) return false;

    const [, received] = sigHeader.split('=');
    const hmac = crypto.createHmac('sha256', WEBHOOK_SECRET);
    hmac.update(raw);
    const expected = hmac.digest('base64');

    return crypto.timingSafeEqual(
        Buffer.from(received, 'base64'),
        Buffer.from(expected,  'base64')
    );
}

export async function POST(req: NextRequest) {
    try {
        const raw  = Buffer.from(await req.arrayBuffer());
        if (!validSignature(req, raw)) {
            console.error('Invalid X-Goog-Signature');
            return NextResponse.json({ error: 'Invalid signature' }, { status: 403 });
        }

        const body = JSON.parse(raw.toString('utf-8'));
        console.log('[BM webhook] payload\n', JSON.stringify(body, null, 2));

        const requestId = body?.requestId;
        const googleMessageId = body?.message?.messageId;
        const content = body?.message?.text;

        if (!googleMessageId || !content || !requestId) {
            return NextResponse.json({ ok: true }, { status: 200 });
        }

        fetch(GRAPHQL_ENDPOINT, {
            method : 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Dg-Auth': DGRAPH_KEY,
                "X-Hubspark-Auth": DG_SECRET,
            },
            body: JSON.stringify({
                query: `
                  mutation AddInboundGoogleMsg(
                    $googleMessageId: String!
                    $requestId: String!
                    $content: String!
                    $direction: String!
                    $status: String!
                    $timestamp: DateTime!
                  ) {
                    addGoogleMessage(input:[{
                      googleMessageId: $googleMessageId
                      requestId: $requestId
                      content: $content
                      direction: $direction
                      status: $status
                      timestamp: $timestamp
                    }]) {
                      googleMessage { id }
                    }
                  }
                `,
                variables: {
                    googleMessageId,
                    requestId,
                    content,
                    direction: 'INBOUND',
                    status: 'received',
                    timestamp: new Date().toISOString(),
                },
            }),
        }).catch(err => console.error('[BM webhook] Dgraph insert error', err));

        return NextResponse.json({ success: true }, { status: 200 });
    } catch (err) {
        console.error('[BM webhook] handler error', err);
        return NextResponse.json({ error: 'Bad request' }, { status: 400 });
    }
}

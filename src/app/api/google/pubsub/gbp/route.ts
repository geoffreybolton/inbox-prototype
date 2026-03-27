import { NextRequest, NextResponse } from 'next/server';

const DG_ENDPOINT = process.env.DGRAPH_GRAPHQL_ENDPOINT!;
const DG_KEY = process.env.DGRAPH_GRAPHQL_KEY!;
const DG_SECRET = process.env.SECRET!;

async function dgraph(query: string, variables: Record<string, any>) {
    return fetch(DG_ENDPOINT, {
        method : 'POST',
        headers: {
            'Content-Type': 'application/json',
            'Dg-Auth': DG_KEY,
            "X-Hubspark-Auth": DG_SECRET,
        },
        body: JSON.stringify({ query, variables }),
    });
}

export async function POST(req: NextRequest) {
    try {
        const envelope = await req.json();
        const b64 = envelope?.message?.data;
        if (!b64) {
            return NextResponse.json({ error: 'no data' }, { status: 400 });
        }

        const decoded = Buffer.from(b64, 'base64').toString('utf-8');
        console.log('[GBP-PubSub] payload\n', decoded);
        const payload = JSON.parse(decoded);

        if (payload.reviewEvent?.review) {
            const { reviewId, comment, starRating } = payload.reviewEvent.review;
            try {
                await dgraph(`
                  mutation ($id:String!,$c:String!,$s:String!) {
                    addReview(input:[{
                      googleReviewId:$id
                      content:$c
                      starRating:$s
                    }]) { review { id } }
                  }
                `,
                    { id: reviewId, c: comment ?? '', s: starRating ?? 'UNSPECIFIED' }
                );
            } catch (e) {
                console.error('[GBP-PubSub] Dgraph Review error', e);
            }
        }

        const qnaEvent = payload.qnaEvent;
        if (qnaEvent?.question) {
            const { questionId, text } = qnaEvent.question;

            if (qnaEvent.updateType === 'NEW_QUESTION') {
                try {
                    await dgraph(`
                      mutation ($id:String!,$t:String!) {
                        addQuestion(input:[{
                          googleQuestionId:$id
                          text:$t
                        }]) { question { id } }
                      }
                    `,
                        { id: questionId, t: text ?? '' }
                    );
                } catch (e) {
                    console.error('[GBP-PubSub] Dgraph Question error', e);
                }
            }

            if (qnaEvent.answer) {
                const { answerId, text: answerText } = qnaEvent.answer;
                try {
                    await dgraph(`
                      mutation ($aId:String!,$txt:String!,$qId:String!) {
                        addAnswer(input:[{
                          googleAnswerId:$aId
                          text:$txt
                          question:{ googleQuestionId:$qId }
                        }]) { answer { id } }
                      }
                    `,
                        { aId: answerId, txt: answerText ?? '', qId: questionId }
                    );
                } catch (e) {
                    console.error('[GBP-PubSub] Dgraph Answer error', e);
                }
            }
        }

        return NextResponse.json({ success: true }, { status: 200 });
    } catch (err) {
        console.error('[GBP-PubSub] handler error', err);
        return NextResponse.json({ ok: true }, { status: 200 });
    }
}

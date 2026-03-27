import { PubSub } from '@google-cloud/pubsub';
import fetch from 'node-fetch';
import * as process from 'node:process';

const SUB_NAME = 'gbp-pull-sub';
const DG_URL = process.env.DGRAPH_GRAPHQL_ENDPOINT!;
const DG_KEY = process.env.DGRAPH_GRAPHQL_KEY!;
const DG_SECRET = process.env.SECRET!;

async function dgraph(query: string, vars: Record<string, any>) {
    const r = await fetch(DG_URL, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'Dg-Auth': DG_KEY,
            "X-Hubspark-Auth": DG_SECRET,
        },
        body: JSON.stringify({ query, variables: vars }),
    });
    if (!r.ok) throw new Error(await r.text());
}

async function processMessage(json: any) {
    if (json.reviewEvent?.review) {
        const { reviewId, comment, starRating } = json.reviewEvent.review;
        await dgraph(`
          mutation ($id:String!,$c:String!,$s:String!) {
            addReview(input:[{ googleReviewId:$id, content:$c, starRating:$s }]) {
              review { id }
            }
          }
        `,
        { id: reviewId, c: comment ?? '', s: starRating ?? 'UNSPECIFIED' }
        );
        return;
    }

    const qna = json.qnaEvent;
    if (qna?.question) {
        const { questionId, text } = qna.question;

        if (qna.updateType === 'NEW_QUESTION') {
            await dgraph(`
              mutation ($id:String!,$t:String!) {
                addQuestion(input:[{ googleQuestionId:$id, text:$t }]) {
                  question { id }
                }
              }
            `,
            { id: questionId, t: text ?? '' }
            );
        }

        if (qna.answer) {
            const { answerId, text: answerText } = qna.answer;
            await dgraph(`
              mutation ($aid:String!,$txt:String!,$qid:String!) {
                addAnswer(input:[{
                  googleAnswerId:$aid
                  text:$txt
                  question:{ googleQuestionId:$qid }
                }]) { answer { id } }
              }
            `,
            { aid: answerId, txt: answerText ?? '', qid: questionId }
            );
        }
    }
}

async function startPull() {
    //const pubsub = new PubSub();
    const pubsub = new PubSub({
        projectId: process.env.GOOGLE_PROJECT_ID,
    });
    const subscription = pubsub.subscription(SUB_NAME, { flowControl: { maxMessages: 10 } });

    console.log('Waiting for GBP Pub/Sub messages...');

    subscription.on('message', async (msg: any) => {
        try {
            const decoded = Buffer.from(msg.data).toString('utf-8');
            const payload = JSON.parse(decoded);
            await processMessage(payload);
            msg.ack();
        } catch (err) {
            console.error('[Worker] failed:', err);
            msg.nack();
        }
    });

    subscription.on('error', (e: any) => {
        console.error('[Worker] subscription error', e);
    });
}

startPull().catch((e) => {
    console.error('Fatal:', e);
    process.exit(1);
});
